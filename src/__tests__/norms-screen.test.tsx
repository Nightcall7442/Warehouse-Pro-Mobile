/**
 * «Нормы»: у кого какая, сколько сделано, поставить и снять.
 *
 * Нарочные поломки: читать сумму parseAmount — падает «5.000.000»; отдавать
 * только изменённое — падает «перенесённая»; считать факт по всем — падает
 * «итог»; показать сбой как «норм нет» — падает «не загрузилось».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter, router: mockRouter, usePathname: () => "/", useLocalSearchParams: () => ({}),
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- настоящий зовёт раз на фокус
    useEffect(() => cb(), []);
  },
}));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../api", () => {
  const fns: Record<string, jest.Mock> = {};
  return new Proxy(fns, { get(target, name: string) { if (name === "__esModule") return true; return (target[name] ??= jest.fn(async () => [])); } });
});

import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import NormsScreen from "../../app/(tabs)/targets";
import { answer, flat, settle, signIn } from "../__mocks__/screen-doubles";
import { useLangStore } from "../i18n";
import { wholeMonth } from "../lib/months";
import { useToastStore } from "../store/toast";

const api = require("../api") as Record<string, jest.Mock>;
const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const now = wholeMonth(0), next = wholeMonth(-1), past = wholeMonth(1);
const norm = (userId: number, userName: string, over: object = {}) => ({
  userId, userName, since: now.from, targetAmount: "150000000.00", actualAmount: "75000000.00", revenueCompletion: 50, orderCountTarget: 120, visitTarget: "90.00", actualOrderCount: 60, actualVisitPct: "78.00", ...over,
});
const VISITORS = [{ id: 5, name: "Рустам Собиров", role: "agent" }, { id: 6, name: "Дилфуза Норматова", role: "agent" }, { id: 31, name: "Мадина Юлдашева", role: "merchandiser" }];

let client: QueryClient;
async function open() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><NormsScreen /></QueryClientProvider>);
  await settle();
}
const press = (testID: string) => fireEvent.click(screen.getByTestId(testID));
const type = (testID: string, value: string) => fireEvent.change(screen.getByTestId(testID), { target: { value } });
const field = (testID: string) => (screen.getByTestId(testID) as HTMLInputElement).value;
const toast = () => useToastStore.getState().toast?.message ?? "";
const offline = () => new Error("Network Error");
const refusal = (text: string) => Object.assign(new Error(text), { serverRejected: true, forHumans: true });

beforeEach(() => {
  signIn("supervisor");
  useLangStore.setState({ lang: "ru" });
  useToastStore.setState({ toast: null });
  alert.mockClear();
  for (const fn of ["getSalesTargetSummary", "getVisitors", "getPlanForecast", "createSalesTarget"]) api[fn].mockReset();
  api.getSalesTargetSummary.mockImplementation(async () => [norm(5, "Рустам Собиров"), norm(31, "Мадина Юлдашева", { targetAmount: "0.00", actualAmount: "9000000.00", orderCountTarget: null, visitTarget: "95.00", actualVisitPct: "57.00" })]);
  api.getVisitors.mockResolvedValue(VISITORS);
  api.getPlanForecast.mockResolvedValue({ company: { plan: null, fact: 0 }, agents: [{ userId: 5, tone: "red" }] });
  api.createSalesTarget.mockResolvedValue({ success: true, id: 1 });
});
afterEach(async () => { await settle(); client.clear(); });

describe("кто сколько сделал", () => {
  it("у каждого — деньги, заказы, визиты; у мерчандайзера полоса по визитам", async () => {
    await open();
    const agent = flat(screen.getByTestId("norm-5"));
    expect(agent).toContain("75из150млн");
    expect(agent).toContain("заказы60из120·визиты78из90%");
    expect(agent).toContain("50%");
    expect(agent).toContain("Недотянет");
    const merch = flat(screen.getByTestId("norm-31"));
    expect(merch).toContain("визиты57из95%");
    // 57 из 95 — это 60 % нормы.
    expect(merch).toContain("60%");
  });

  it("итог — только те, у кого норма по деньгам: чужая выручка завысила бы выполнение", async () => {
    await open();
    expect(flat(screen.getByTestId("norms-total"))).toBe("План150млнФакт75млнВыполнено50%");
  });

  it("не загрузилось — сказано так, а не «норм нет»", async () => {
    api.getSalesTargetSummary.mockRejectedValue(offline());
    await open();
    expect(screen.getByText("Не удалось загрузить нормы")).toBeTruthy();
    expect(screen.queryByText("Норм на этот месяц нет")).toBeNull();
    // Кому «поставить» — тоже неизвестно: норма у человека может быть.
    expect(screen.queryByTestId("norm-set-5")).toBeNull();
  });

  it("обновить не вышло — нормы на месте, с пометкой", async () => {
    await open();
    api.getSalesTargetSummary.mockRejectedValue(offline());
    await act(async () => { await client.invalidateQueries({ queryKey: ["salesTargetSummary"] }); });
    expect(await screen.findByTestId("stale-note")).toBeTruthy();
    expect(screen.getByTestId("norm-5")).toBeTruthy();
  });

  it("ниже — у кого нормы нет", async () => {
    await open();
    expect(screen.getByTestId("norm-set-6")).toBeTruthy();
    expect(screen.queryByTestId("norm-set-5")).toBeNull();
    expect(screen.queryByTestId("norms-people-lost")).toBeNull();
  });

  it("сотрудники не загрузились — сказано, а не «норма есть у всех»; «Повторить» спрашивает снова", async () => {
    api.getVisitors.mockRejectedValue(offline());
    await open();
    expect(screen.getByTestId("norm-5")).toBeTruthy();
    const lost = screen.getByTestId("norms-people-lost");
    expect(lost.textContent).toContain("Сотрудники не загрузились");
    api.getVisitors.mockResolvedValue(VISITORS);
    fireEvent.click(screen.getByLabelText("Повторить"));
    await settle();
    expect(screen.queryByTestId("norms-people-lost")).toBeNull();
    expect(screen.getByTestId("norm-set-6")).toBeTruthy();
  });
});

describe("поставить норму", () => {
  it("«5.000.000» — пять миллионов, а не пять; месяц — целиком", async () => {
    await open();
    press("norm-set-6");
    type("norm-sum", "5.000.000");
    expect(screen.getByText("5 млн")).toBeTruthy();
    type("norm-orders", "80");
    press("norm-save");
    await waitFor(() => expect(api.createSalesTarget).toHaveBeenCalledWith({ userId: 6, periodType: "monthly", periodStart: now.from, periodEnd: now.to, targetAmount: 5_000_000, orderCountTarget: 80, visitTarget: null }));
    await waitFor(() => expect(toast()).toBe("Норма поставлена"));
    await waitFor(() => expect(screen.queryByTestId("norm-window")).toBeNull());
    expect(api.getSalesTargetSummary.mock.calls.length).toBeGreaterThan(1);
  });

  it("действующая норма видна в полях; меняем одно — остальное не теряется", async () => {
    await open();
    press("norm-5");
    expect([field("norm-sum"), field("norm-orders"), field("norm-visits")]).toEqual(["150 000 000", "120", "90"]);
    expect(screen.getByTestId("norm-save").getAttribute("aria-disabled")).toBe("true");
    type("norm-orders", "130");
    press("norm-save");
    await waitFor(() => expect(api.createSalesTarget).toHaveBeenCalledWith(expect.objectContaining({ targetAmount: 150_000_000, orderCountTarget: 130, visitTarget: 90 })));
    await waitFor(() => expect(toast()).toBe("Норма изменена"));
  });

  it("перенесённая с прошлого месяца: сказано, с какого числа, и сохраняется целиком", async () => {
    api.getSalesTargetSummary.mockResolvedValue([norm(5, "Рустам Собиров", { since: past.from })]);
    await open();
    press("norm-5");
    expect(screen.getByText(/^Действует с 1 /)).toBeTruthy();
    type("norm-sum", "160 000 000");
    press("norm-save");
    await waitFor(() => expect(api.createSalesTarget).toHaveBeenCalledWith(expect.objectContaining({ periodStart: now.from, targetAmount: 160_000_000, orderCountTarget: 120, visitTarget: 90 })));
  });

  it("прежний сервер не сказал про заказы и визиты — их не трогаем", async () => {
    api.getSalesTargetSummary.mockResolvedValue([{ userId: 5, userName: "Рустам Собиров", targetAmount: "150000000.00", actualAmount: "0.00", revenueCompletion: 0 }]);
    await open();
    press("norm-5");
    type("norm-sum", "160000000");
    press("norm-save");
    await waitFor(() => expect(api.createSalesTarget).toHaveBeenCalled());
    const sent = api.createSalesTarget.mock.calls[0][0];
    expect([sent.targetAmount, sent.orderCountTarget, sent.visitTarget]).toEqual([160_000_000, undefined, undefined]);
  });

  it("мерчандайзеру — только визиты", async () => {
    await open();
    press("norm-31");
    expect(screen.queryByTestId("norm-sum")).toBeNull();
    expect(screen.queryByTestId("norm-orders")).toBeNull();
    type("norm-visits", "100");
    press("norm-save");
    await waitFor(() => expect(api.createSalesTarget).toHaveBeenCalledWith(expect.objectContaining({ userId: 31, targetAmount: 0, orderCountTarget: null, visitTarget: 100 })));
  });

  it.each([["norm-sum", "пять", "Напишите сумму цифрами"], ["norm-orders", "12,5", "Целое число заказов"], ["norm-visits", "120", "От 0 до 100 %"]])("%s «%s» — сказано, что не так, и не уходит", async (id, value, words) => {
    await open();
    press("norm-5");
    type(id, value);
    expect(screen.getByText(words)).toBeTruthy();
    press("norm-save");
    expect(api.createSalesTarget).not.toHaveBeenCalled();
  });

  it("отказ сервера: причина сказана, набранное на месте", async () => {
    api.createSalesTarget.mockRejectedValue(refusal("Сотрудник не найден в вашей организации"));
    await open();
    press("norm-5");
    type("norm-sum", "1000000");
    press("norm-save");
    await waitFor(() => expect(toast()).toBe("Сотрудник не найден в вашей организации"));
    expect(field("norm-sum")).toBe("1000000");
  });

  it("снять — после «да»: всё пусто, а прошлая норма больше не действует", async () => {
    await open();
    press("norm-5");
    press("norm-off");
    expect(answer(alert, false)).toBe("Снять норму?");
    expect(api.createSalesTarget).not.toHaveBeenCalled();
    press("norm-off");
    answer(alert, true);
    await waitFor(() => expect(api.createSalesTarget).toHaveBeenCalledWith(expect.objectContaining({ targetAmount: 0, orderCountTarget: null, visitTarget: null })));
    await waitFor(() => expect(toast()).toBe("Норма снята"));
  });

  it("закрыть с набранным — после вопроса", async () => {
    await open();
    press("norm-5");
    type("norm-sum", "1");
    fireEvent.click(screen.getAllByLabelText("Закрыть").at(-1)!);
    expect(answer(alert, false)).toBe("Закрыть без сохранения?");
    expect(field("norm-sum")).toBe("1");
  });
});

describe("другие месяцы", () => {
  it("следующий — норму ставят заранее, «сделано» ещё нет", async () => {
    await open();
    press("month-next");
    await settle();
    expect(api.getSalesTargetSummary).toHaveBeenLastCalledWith(next.key);
    expect(flat(screen.getByTestId("norms-total"))).toBe("План150млн");
    expect(flat(screen.getByTestId("norm-5"))).not.toContain("50%");
    press("norm-5");
    type("norm-sum", "170000000");
    press("norm-save");
    await waitFor(() => expect(api.createSalesTarget).toHaveBeenCalledWith(expect.objectContaining({ periodStart: next.from, periodEnd: next.to })));
  });

  it("прошедший — только посмотреть", async () => {
    await open();
    press("month-prev");
    await settle();
    expect(api.getSalesTargetSummary).toHaveBeenLastCalledWith(past.key);
    expect(screen.queryByTestId("norm-set-6")).toBeNull();
    press("norm-5");
    expect(screen.queryByTestId("norm-window")).toBeNull();
    // Прогноз — про идущий месяц, прошедшему его не приписываем.
    expect(flat(screen.getByTestId("norm-5"))).not.toContain("Недотянет");
  });
});
