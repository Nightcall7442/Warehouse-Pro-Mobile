/**
 * «Планы» супервайзера: видно каждого, визит можно перенести, передать, снять.
 *
 * Нарочные поломки: показать сбой пустым днём — падает «не загрузилось»; отдать
 * в перенос закрытый визит — падает «выбор»; закрывать окно при отказе — падает
 * «отказ»; назначать на прошедший день — падает «со вчерашнего экрана».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter, router: mockRouter, usePathname: () => "/", useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- настоящий зовёт раз на фокус
    useEffect(() => cb(), []);
  },
}));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../hooks/useToday", () => ({ useToday: () => "2026-12-24" }));
jest.mock("../api", () => {
  const fns: Record<string, jest.Mock> = {};
  return new Proxy(fns, { get(target, name: string) { if (name === "__esModule") return true; return (target[name] ??= jest.fn(async () => [])); } });
});

import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { SupervisorPlansView } from "../components/plans";
import { answer, flat, settle, signIn } from "../__mocks__/screen-doubles";
import { keyboardAway, tapField, typingIn, watchKeyboard } from "../__mocks__/typing-double";
import { useLangStore } from "../i18n";
import { useToastStore } from "../store/toast";

const api = require("../api") as Record<string, jest.Mock>;
const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const DAY = "2026-12-24";
const SHOPS = ["Барака", "Навруз", "Гулистон", "Чорсу"].map((name, i) => ({ id: i + 1, name, address: `Улица ${i + 1}`, territoryName: i < 2 ? "Марказ" : "Шовот" }));
const visit = (id: number, agentId: number, agentName: string, status: string, shop: number, over: object = {}) =>
  ({ id, planDate: DAY, status, agentId, agentName, shopId: shop, shopName: SHOPS[shop - 1].name, shopAddress: SHOPS[shop - 1].address, shopDebt: "0", visitedAt: status === "visited" ? "2026-12-24T04:40:00.000Z" : null, ...over });
const TODAY = () => [
  visit(11, 5, "Рустам Собиров", "visited", 1, { noOrderReason: "no_money", hasOrder: false }), visit(12, 5, "Рустам Собиров", "planned", 2, { shopDebt: "850000.00" }), visit(13, 5, "Рустам Собиров", "planned", 3),
  visit(21, 6, "Рустам Собиров", "planned", 4),
];
const VISITORS = [{ id: 5, name: "Рустам Собиров", role: "agent" }, { id: 6, name: "Рустам Собиров", role: "agent" }, { id: 31, name: "Мадина Юлдашева", role: "merchandiser" }];

let client: QueryClient;
async function open(props: { over?: boolean } = {}) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><SupervisorPlansView {...props} /></QueryClientProvider>);
  await settle();
}
const press = (testID: string) => fireEvent.click(screen.getByTestId(testID));
const pressText = (words: string, box: HTMLElement = document.body) => fireEvent.click(within(box).getByText(words));
const toast = () => useToastStore.getState().toast?.message ?? "";
const offline = () => new Error("Network Error");
const refusal = (text: string) => Object.assign(new Error(text), { serverRejected: true, forHumans: true });

beforeEach(() => {
  signIn("supervisor");
  useLangStore.setState({ lang: "ru" });
  useToastStore.setState({ toast: null });
  mockParams = {};
  alert.mockClear();
  mockRouter.push.mockClear();
  for (const fn of ["getPlans", "getVisitors", "getAllShops", "movePlans", "removePlans", "createPlans"]) api[fn].mockReset();
  api.getPlans.mockImplementation(async (_: unknown, day: string) => (day === DAY ? TODAY() : []));
  api.getVisitors.mockResolvedValue(VISITORS);
  api.getAllShops.mockResolvedValue(SHOPS);
  api.movePlans.mockImplementation(async (i: { planIds: number[] }) => ({ moved: i.planIds.length, skipped: 0 }));
  api.removePlans.mockImplementation(async (ids: number[]) => ({ removed: ids.length, kept: 0 }));
  api.createPlans.mockImplementation(async (i: { shopIds: number[] }) => ({ created: i.shopIds.length, skipped: 0, closed: 0, notFound: 0 }));
});
afterEach(async () => { await settle(); client.clear(); });

describe("день команды", () => {
  it("каждый — своей строкой с ходом дня, внизу — кому не назначено", async () => {
    await open();
    expect(flat(screen.getByTestId("plan-person-5"))).toContain("1из3");
    expect(flat(screen.getByTestId("plan-person-6"))).toContain("0из1");
    expect(flat(document.body)).toContain("Пройдено1из4");
    expect(screen.getByTestId("plan-free-31")).toBeTruthy();
    expect(screen.queryByTestId("plan-free-5")).toBeNull();
  });

  it("визит сделан, а время не записано — «визитов ещё не было» рядом с «1 из 3» не пишем", async () => {
    api.getPlans.mockResolvedValue(TODAY().map(p => ({ ...p, visitedAt: null })));
    await open();
    const row = screen.getByTestId("plan-person-5").textContent;
    expect(row).toContain("1 из 3");
    expect(row).not.toContain("не было");
    expect(screen.getByTestId("plan-person-6").textContent).toContain("визитов ещё не было");
  });

  it("не загрузилось — сказано так, а не «визиты не назначены»", async () => {
    api.getPlans.mockRejectedValue(offline());
    await open();
    expect(screen.getByText("Не удалось загрузить планы")).toBeTruthy();
    expect(screen.queryByText("Визиты ещё не назначены")).toBeNull();
    // И «без визитов» тоже не утверждаем: мы этого не знаем.
    expect(screen.queryByTestId("plan-free-31")).toBeNull();
    api.getPlans.mockResolvedValue(TODAY());
    pressText("Повторить");
    await screen.findByTestId("plan-person-5");
  });

  it("обновить не вышло — вчерашний ответ на месте, с пометкой", async () => {
    await open();
    api.getPlans.mockRejectedValue(offline());
    await act(async () => { await client.invalidateQueries({ queryKey: ["supervisorPlans"] }); });
    expect(await screen.findByTestId("stale-note")).toBeTruthy();
    expect(screen.getByTestId("plan-person-5")).toBeTruthy();
  });

  it("пустой день — словами, и сразу видно, кому назначить", async () => {
    api.getPlans.mockResolvedValue([]);
    await open();
    expect(screen.getByText("Визиты ещё не назначены")).toBeTruthy();
    expect(screen.getAllByText("Назначить")).toHaveLength(3);
  });

  it("человек раскрывается, у визита — причина «без заказа»", async () => {
    await open();
    expect(screen.queryByTestId("plan-visit-11")).toBeNull();
    press("plan-person-5");
    expect(flat(screen.getByTestId("plan-visit-11"))).toContain("Беззаказа:нетденег");
    expect(flat(screen.getByTestId("plan-visit-12"))).toContain("Долг850000");
    press("plan-person-5");
    expect(screen.queryByTestId("plan-visit-11")).toBeNull();
  });

  it("со страницы сотрудника — только его день, раскрытый; дальше — вся команда", async () => {
    mockParams = { agent: "5" };
    await open({ over: true });
    expect(screen.getByTestId("plan-visit-12")).toBeTruthy();
    expect(screen.queryByTestId("plan-person-6")).toBeNull();
    press("plans-everyone");
    expect(screen.getByTestId("plan-person-6")).toBeTruthy();
  });

  it("прошедший день: незакрытое — «Пропущен», менять и назначать нечего", async () => {
    api.getPlans.mockImplementation(async () => TODAY());
    await open();
    press("day-2026-12-23");
    await settle();
    expect(screen.queryByTestId("plans-select")).toBeNull();
    expect(screen.queryByTestId("assign-31")).toBeNull();
    press("plan-person-6");
    expect(flat(screen.getByTestId("plan-visit-21"))).toContain("Пропущен");
    press("plan-visit-21");
    const box = await screen.findByTestId("visit-window");
    expect(within(box).queryByText("Перенести")).toBeNull();
  });

  it("неделя листается стрелкой, «Сегодня» возвращает", async () => {
    await open();
    press("week-next");
    await settle();
    expect(api.getPlans).toHaveBeenLastCalledWith(undefined, "2026-12-31");
    press("plans-today");
    await settle();
    expect(screen.getByTestId("plan-person-5")).toBeTruthy();
  });
});

describe("окно визита", () => {
  const openVisit = async (id: number, person = 5) => { await open(); press(`plan-person-${person}`); press(`plan-visit-${id}`); return screen.findByTestId("visit-window"); };

  it("закрытый визит показывают, но не двигают", async () => {
    const box = await openVisit(11);
    expect(flat(box)).toContain("Посещён");
    expect(flat(box)).toContain("Беззаказа");
    expect(within(box).queryByText("Перенести")).toBeNull();
  });

  it("перенести: день, кнопка с этим днём — и сказано, что вышло", async () => {
    const box = await openVisit(12);
    pressText("Перенести", box);
    expect(screen.queryByTestId(`chip-${DAY}`)).toBeNull();
    press("chip-2026-12-26");
    expect(flat(screen.getByTestId("visit-move"))).toBe("Перенести:суббота,26декабря");
    press("visit-move");
    await waitFor(() => expect(api.movePlans).toHaveBeenCalledWith({ planIds: [12], planDate: "2026-12-26" }));
    await waitFor(() => expect(toast()).toBe("Перенесено визитов: 1"));
    await waitFor(() => expect(screen.queryByTestId("visit-window")).toBeNull());
    // Список перечитан: визита в нём больше нет.
    expect(api.getPlans.mock.calls.filter(c => c[1] === DAY).length).toBeGreaterThan(1);
  });

  it("магазин там уже стоит — так и сказано, а не «перенесено»", async () => {
    api.movePlans.mockResolvedValue({ moved: 0, skipped: 1 });
    const box = await openVisit(12);
    pressText("Перенести", box);
    press("chip-2026-12-25");
    press("visit-move");
    await waitFor(() => expect(toast()).toBe("Остались на месте: 1 — эти магазины там уже стоят в плане"));
  });

  it("передать: самого владельца в списке нет, у остальных видно их загрузку", async () => {
    const box = await openVisit(12);
    pressText("Передать", box);
    expect(screen.queryByTestId("person-5")).toBeNull();
    expect(flat(screen.getByTestId("person-6"))).toContain("1визитнаэтотдень");
    expect(flat(screen.getByTestId("person-31"))).toContain("мерчандайзер·свободно");
    press("person-31");
    press("visit-give");
    await waitFor(() => expect(api.movePlans).toHaveBeenCalledWith({ planIds: [12], agentId: 31 }));
    await waitFor(() => expect(toast()).toBe("Передано визитов: 1"));
  });

  it("отказ: причина сказана, окно и выбор на месте", async () => {
    api.movePlans.mockRejectedValue(refusal("Эти визиты уже отмечены, сняты или прошли"));
    const box = await openVisit(12);
    pressText("Перенести", box);
    press("chip-2026-12-25");
    press("visit-move");
    await waitFor(() => expect(toast()).toBe("Эти визиты уже отмечены, сняты или прошли"));
    expect(flat(screen.getByTestId("visit-move"))).toBe("Перенести:пятница,25декабря");
  });

  it("снять — только после «да»", async () => {
    await openVisit(12);
    press("visit-remove");
    expect(answer(alert, false)).toBe("Снять визит?");
    expect(api.removePlans).not.toHaveBeenCalled();
    press("visit-remove");
    answer(alert, true);
    await waitFor(() => expect(api.removePlans).toHaveBeenCalledWith([12]));
    await waitFor(() => expect(toast()).toBe("Снято визитов: 1"));
  });
});

describe("выбор нескольких", () => {
  it("весь день сотрудника одним нажатием — только то, что ещё можно двигать", async () => {
    await open();
    press("plans-select");
    press("pick-all-5");
    expect(screen.getByText("Выбрано: 2")).toBeTruthy();
    press("picked-move");
    press("chip-2026-12-25");
    press("visit-move");
    await waitFor(() => expect(api.movePlans).toHaveBeenCalledWith({ planIds: [12, 13], planDate: "2026-12-25" }));
    // Сделано — выбор снят.
    await waitFor(() => expect(screen.queryByTestId("picked-move")).toBeNull());
  });

  it("закрытый тем временем визит выпадает из выбора", async () => {
    await open();
    press("plans-select");
    press("pick-all-5");
    api.getPlans.mockResolvedValue(TODAY().map(p => (p.id === 13 ? { ...p, status: "visited", visitedAt: "2026-12-24T05:00:00.000Z" } : p)));
    await act(async () => { await client.invalidateQueries({ queryKey: ["supervisorPlans"] }); });
    expect(await screen.findByText("Выбрано: 1")).toBeTruthy();
    press("picked-remove");
    answer(alert, true);
    await waitFor(() => expect(api.removePlans).toHaveBeenCalledWith([12]));
  });

  it("поштучно: закрытый не отмечается, повторное нажатие снимает", async () => {
    await open();
    press("plans-select");
    press("plan-person-5");
    const ticked = (testID: string) => screen.getByTestId(testID).querySelector('[name="check"]') !== null;
    press("plan-visit-11");
    expect(screen.getByText("Выбрано: 0")).toBeTruthy();
    expect(ticked("plan-visit-11")).toBe(false);
    press("plan-visit-12");
    expect(screen.getByText("Выбрано: 1")).toBeTruthy();
    expect(ticked("plan-visit-12")).toBe(true);
    press("plan-visit-12");
    expect(screen.getByText("Выбрано: 0")).toBeTruthy();
  });

  it("другой день — выбор снят: чужие визиты с собой не несём", async () => {
    await open();
    press("plans-select");
    press("pick-all-5");
    press("day-2026-12-25");
    await settle();
    expect(screen.queryByTestId("picked-move")).toBeNull();
  });
});

describe("назначить", () => {
  it("мерчандайзеру без визитов — один магазин и заметка", async () => {
    await open();
    press("assign-31");
    await screen.findByTestId("area-Марказ");
    expect(flat(screen.getByTestId("assign-who"))).toContain("МадинаЮлдашева");
    press("area-Марказ");
    press("shop-2");
    fireEvent.change(screen.getByTestId("assign-note"), { target: { value: " Полка у входа " } });
    expect(flat(screen.getByTestId("assign-save"))).toBe("Назначить1визитнасегодня");
    press("assign-save");
    await waitFor(() => expect(api.createPlans).toHaveBeenCalledWith({ agentId: 31, shopIds: [2], planDate: DAY, notes: "Полка у входа" }));
    await waitFor(() => expect(toast()).toBe("Создано визитов: 1"));
  });

  it("вся территория — без тех магазинов, что у него уже стоят", async () => {
    await open();
    press("plans-assign");
    await screen.findByTestId("area-Марказ");
    press("assign-who");
    press("person-5");
    press("area-Шовот");
    expect(flat(screen.getByTestId("shop-3"))).toContain("ужевпланенаэтотдень");
    // Магазин другого сотрудника назначить можно, но видно, у кого он.
    expect(flat(screen.getByTestId("shop-4"))).toContain("вплане:РустамСобиров");
    press("shop-3");
    press("area-all-Шовот");
    press("chip-2026-12-25");
    await settle();
    // Назавтра у него пусто — в территории оба магазина, но выбран был один.
    expect(flat(screen.getByTestId("assign-save"))).toBe("Назначить1визитназавтра");
    press("assign-save");
    await waitFor(() => expect(api.createPlans).toHaveBeenCalledWith({ agentId: 5, shopIds: [4], planDate: "2026-12-25", notes: undefined }));
  });

  it("выбрали магазин, потом человека, у которого он уже стоит, — в счёт не идёт", async () => {
    await open();
    press("plans-assign");
    await screen.findByTestId("area-Шовот");
    press("assign-who");
    press("person-6");
    press("area-Шовот");
    press("shop-3");
    expect(flat(screen.getByTestId("assign-save"))).toBe("Назначить1визитнасегодня");
    press("assign-who");
    press("person-5");
    expect(flat(screen.getByTestId("assign-save"))).toBe("Выберитемагазины");
  });

  it("открыт один сотрудник, а назначили другому — видна вся команда", async () => {
    mockParams = { agent: "5" };
    await open({ over: true });
    press("plans-assign");
    await screen.findByTestId("area-all-Марказ");
    expect(flat(screen.getByTestId("assign-who"))).toContain("3визитанаэтотденьужеесть");
    press("assign-who");
    press("person-6");
    press("area-all-Марказ");
    press("assign-save");
    await waitFor(() => expect(api.createPlans).toHaveBeenCalled());
    expect(await screen.findByTestId("plan-visit-21")).toBeTruthy();
  });

  it("со вчерашнего экрана назначают на сегодня", async () => {
    await open();
    press("day-2026-12-23");
    await settle();
    press("plans-assign");
    await screen.findByTestId("area-all-Марказ");
    press("assign-who");
    press("person-6");
    press("area-all-Марказ");
    expect(flat(screen.getByTestId("assign-save"))).toBe("Назначить2визитанасегодня");
  });

  it("далёкий день экрана остаётся выбранным", async () => {
    await open();
    for (let i = 0; i < 3; i++) press("week-next");
    await settle();
    press("plans-assign");
    await screen.findByTestId("area-all-Марказ");
    expect(screen.getByTestId("chip-2027-01-14").getAttribute("aria-checked") ?? flat(screen.getByTestId("chip-2027-01-14"))).toBeTruthy();
    press("assign-who");
    press("person-5");
    press("area-all-Марказ");
    expect(flat(screen.getByTestId("assign-save"))).toBe("Назначить2визитана14января");
  });

  it("магазины не загрузились — сказано так, а не «магазинов нет»", async () => {
    api.getAllShops.mockRejectedValue(offline());
    await open();
    press("plans-assign");
    expect(await screen.findByText("Магазины не загрузились")).toBeTruthy();
    expect(screen.queryByText("Магазинов пока нет")).toBeNull();
  });

  it("закрыть с выбранным — после вопроса", async () => {
    await open();
    press("assign-31");
    press((await screen.findByTestId("area-all-Марказ")).getAttribute("data-testid")!);
    fireEvent.click(screen.getAllByLabelText("Закрыть").at(-1)!);
    expect(answer(alert, false)).toBe("Закрыть, не назначив?");
    expect(screen.getByTestId("assign-window")).toBeTruthy();
    fireEvent.click(screen.getAllByLabelText("Закрыть").at(-1)!);
    answer(alert, true);
    await waitFor(() => expect(screen.queryByTestId("assign-window")).toBeNull());
  });
});

describe("клавиатура", () => {
  const hung = watchKeyboard();

  it("искали магазин, потом человека — каждое поле уходит без неё", async () => {
    api.getVisitors.mockResolvedValue([...VISITORS, ...Array.from({ length: 9 }, (_, i) => ({ ...VISITORS[0], id: 80 + i, name: `Сотрудник ${i}` }))]);
    await open();
    press("plans-assign");
    tapField(await screen.findByTestId("assign-search"));
    press("assign-who");
    expect(typingIn()).toBeNull();
    await keyboardAway();
    expect(screen.queryByTestId("assign-search")).toBeNull();
    tapField(await screen.findByTestId("people-search"));
    press("person-5");
    expect(typingIn()).toBeNull();
    await keyboardAway();
    expect(await screen.findByTestId("assign-search")).toBeTruthy();
    expect(hung).toEqual([]);
  });
});
