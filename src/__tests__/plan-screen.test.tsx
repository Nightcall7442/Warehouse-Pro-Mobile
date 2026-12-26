/**
 * «План» — маршрут на сегодня.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 *  • Кнопки «Отложить» и «Готово» у каждого визита, а до магазина, карты и
 *    телефона отсюда не добраться; просьбу супервайзера экран не показывал.
 *  • «Готово» на медленной связи уходило дважды.
 *  • Маршрут жил в памяти: приложение выгрузилось без связи — отмечать нечего.
 *  • План клал под ключ «Зарплаты» одно число — и «Зарплата» падала.
 *  • Отмеченный уезжал вниз, на его место вставал следующий — и второе касание
 *    закрывало его, ещё не посещённого.
 *  • Сбой связи внизу экрана читался как «Все магазины без задолженности».
 *
 * Нарочные поломки: убрать проверку running в useVisitMark — падает «дважды»;
 * убрать meant у «Готово» — падает «встал под палец»;
 * выдать копию за другое число — падает «вчерашний маршрут»; вернуть
 * .then(r => r.totalSalary) в запрос — падает «зарплата».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  router: mockRouter,
  useLocalSearchParams: () => ({}),
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- настоящий зовёт раз на фокус
    useEffect(() => cb(), []);
  },
}));
jest.mock("../api", () => {
  const fns: Record<string, jest.Mock> = {};
  return new Proxy(fns, {
    get(target, name: string) {
      if (name === "__esModule") return true;
      if (!target[name]) target[name] = jest.fn(async () => []);
      return target[name];
    },
  });
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../lib/visit-ping", () => ({ sendVisitPing: jest.fn(async () => {}) }));

import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Linking } from "react-native";
import { useAuthStore } from "../store/auth";
import { useVisitQueue } from "../store/visit-queue";
import { useOfflineStore } from "../store/offline";
import { useLangStore } from "../i18n";
import { IN_FLIGHT_MS } from "../hooks/useSteady";
import { dayKey } from "../lib/dates";
import PlanScreen from "../../app/(tabs)/plan";

const api = require("../api") as Record<string, jest.Mock>;
const today = dayKey(new Date());
const plan = (id: number, over: object = {}) => ({
  id, planDate: today, status: "planned", shopId: 100 + id, shopName: `Точка ${id}`, shopAddress: `ул. Навои, ${id}`, shopDebt: "0", hasOrder: true,
  shopPhone: "+998 90 123 45 67", shopGpsLat: String(41 + id / 100), shopGpsLng: "69.2", shopPhotoUrl: null, ...over,
});
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 30)); });
/** Человек увидел, что строки встали иначе, и нажал уже по новой. */
const clock = Date.now;
let ahead = 0;
const lookAgain = () => { ahead += IN_FLIGHT_MS; };

function show(role = "agent") {
  useAuthStore.setState({ user: { id: 10, name: "Агент", role } as never, isAuthenticated: true } as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { client, ...render(<QueryClientProvider client={client}><PlanScreen /></QueryClientProvider>) };
}

beforeEach(async () => {
  ahead = 0;
  jest.spyOn(Date, "now").mockImplementation(() => clock() + ahead);
  await AsyncStorage.clear();
  for (const f of Object.values(mockRouter)) f.mockClear();
  useLangStore.setState({ lang: "ru" });
  useVisitQueue.setState({ actions: [], loaded: true, syncing: false });
  useOfflineStore.setState({ orders: [], deliveryActions: [], loaded: true } as never);
  api.getPlans.mockReset().mockResolvedValue([]);
  api.getMyShops.mockReset().mockResolvedValue([]);
  api.updatePlanStatus.mockReset().mockResolvedValue(undefined);
  api.getMyQuota.mockReset().mockResolvedValue(null);
  api.getAgentKpi.mockReset().mockResolvedValue(null);
  api.getMySalary.mockReset().mockResolvedValue({ totalSalary: 4_250_000, breakdown: { fraudDeduction: 0 } });
});

describe("визиты", () => {
  it("развёрнут следующий; остальные — строками, нажатие разворачивает", async () => {
    api.getPlans.mockResolvedValue([plan(1), plan(2)]);
    show();
    expect(await screen.findByText("1 · следующий визит")).toBeTruthy();
    // Кнопка «Готово» развёрнутого и та же под сдвигом у второй строки.
    expect(screen.getAllByLabelText("Отметить с фото")).toHaveLength(1);
    fireEvent.click(screen.getByText("Точка 2"));
    expect(await screen.findByText("2 по маршруту")).toBeTruthy();
    expect(screen.getAllByLabelText("Отметить с фото")).toHaveLength(1);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("под рукой: магазин, заказ, карта, звонок; просьба супервайзера и долг видны", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined as never);
    api.getPlans.mockResolvedValue([plan(1, { notes: "Проверьте холодильник", shopDebt: "1500000" })]);
    show();
    expect(await screen.findByText("Проверьте холодильник")).toBeTruthy();
    expect(screen.getByText(/^Долг 1.500.000/)).toBeTruthy();
    fireEvent.click(screen.getByText("Заказ"));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/order/new", params: { shopId: "101", shopName: "Точка 1" } });
    fireEvent.click(screen.getAllByText("Точка 1")[0]);
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/shop/[id]", params: { id: "101" } });
    fireEvent.click(screen.getByText("Маршрут"));
    expect(open).toHaveBeenLastCalledWith("https://yandex.ru/maps/?rtext=~41.01,69.2&rtt=auto");
    fireEvent.click(screen.getByText("Позвонить"));
    expect(open).toHaveBeenLastCalledWith("tel:+998901234567");
    open.mockRestore();
  });

  it("«Готово», нажатое дважды на медленной связи, уходит один раз", async () => {
    let answer = () => {};
    api.updatePlanStatus.mockImplementation(() => new Promise<void>(resolve => { answer = resolve; }));
    api.getPlans.mockResolvedValue([plan(1)]);
    show();
    const done = await screen.findByText("Готово");
    fireEvent.click(done);
    fireEvent.click(done);
    await settle();
    expect(api.updatePlanStatus).toHaveBeenCalledTimes(1);
    // Ответ пришёл — визит сразу среди пройденных, список сервера ждать не надо.
    api.getPlans.mockImplementation(() => new Promise(() => {}));
    await act(async () => { answer(); });
    expect(await screen.findByText("Пройдено")).toBeTruthy();
    expect(screen.getByText("Все визиты пройдены")).toBeTruthy();
  });

  it("следующий встал под палец — второе «Готово» его не закрывает, нажатое по нему закрывает", async () => {
    api.getPlans.mockResolvedValue([plan(1), plan(2), plan(3)]);
    show();
    api.getPlans.mockImplementation(() => new Promise(() => {}));
    await screen.findByText("1 · следующий визит");
    fireEvent.click(screen.getAllByText("Готово")[0]);
    expect(await screen.findByText("2 · следующий визит")).toBeTruthy();
    for (const name of ["Готово", "Отложить", "Заказ"]) fireEvent.click(screen.getAllByText(name)[0]);
    await settle();
    expect(api.updatePlanStatus).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).not.toHaveBeenCalled();
    lookAgain();
    fireEvent.click(screen.getAllByText("Готово")[0]);
    await waitFor(() => expect(api.updatePlanStatus).toHaveBeenCalledTimes(2));
    expect(api.updatePlanStatus.mock.calls.map(c => c[0])).toEqual([1, 2]);
  });

  it("«Отложить» не прячет визит насовсем: «Вернуть» — и он снова в плане", async () => {
    api.getPlans.mockResolvedValue([plan(1)]);
    show();
    api.getPlans.mockImplementation(() => new Promise(() => {}));
    fireEvent.click(await screen.findByText("Отложить"));
    expect(await screen.findByText("Отложены")).toBeTruthy();
    expect(api.updatePlanStatus).toHaveBeenLastCalledWith(1, "skipped", expect.any(String));
    lookAgain();
    fireEvent.click(screen.getByText("Вернуть"));
    expect(await screen.findByText("1 · следующий визит")).toBeTruthy();
    expect(api.updatePlanStatus).toHaveBeenLastCalledWith(1, "planned", expect.any(String));
  });

  it("мерчандайзер: «Готово» — это отчёт; ни заказа, ни камеры, ни чужой нормы", async () => {
    api.getPlans.mockResolvedValue([plan(1)]);
    show("merchandiser");
    fireEvent.click(await screen.findByText("Готово"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/merchandiser/visit", params: { planId: "1", shopId: "101", shopName: "Точка 1" } });
    expect(api.updatePlanStatus).not.toHaveBeenCalled();
    expect(screen.queryByText("Заказ")).toBeNull();
    expect(screen.queryByLabelText("Отметить с фото")).toBeNull();
    expect(screen.queryByText("Норма на этот месяц не назначена")).toBeNull();
  });
});

describe("нет связи", () => {
  it("сбой назван сбоем: ни «визитов нет», ни «без задолженности»", async () => {
    api.getPlans.mockRejectedValue(new Error("Network Error"));
    show();
    expect(await screen.findByText("Не удалось загрузить план")).toBeTruthy();
    expect(screen.queryByText("На сегодня визитов нет")).toBeNull();
    expect(screen.queryByText("Все магазины без задолженности")).toBeNull();
  });

  it("маршрут переживает перезапуск: показан сохранённый и сказано, что он сохранённый", async () => {
    api.getPlans.mockResolvedValue([plan(1), plan(2)]);
    const first = show();
    await screen.findByText("1 · следующий визит");
    await settle();
    first.unmount();
    api.getPlans.mockRejectedValue(new Error("Network Error"));
    show();
    expect(await screen.findByText("1 · следующий визит")).toBeTruthy();
    expect(await screen.findByTestId("stale-note")).toBeTruthy();
    expect(screen.queryByText("Не удалось загрузить план")).toBeNull();
  });

  it("вчерашний маршрут за сегодняшний не выдаётся", async () => {
    await AsyncStorage.setItem("offlineCopy.plans.10", JSON.stringify({ savedAt: new Date(Date.now() - 86_400_000).toISOString(), data: { day: "2020-01-01", plans: [plan(1)] } }));
    api.getPlans.mockRejectedValue(new Error("Network Error"));
    show();
    expect(await screen.findByText("Не удалось загрузить план")).toBeTruthy();
    expect(screen.queryByText("Точка 1")).toBeNull();
  });

  it("отметка легла в очередь — визит пройден и помечен, что ещё не отправлен", async () => {
    api.getPlans.mockResolvedValue([plan(1)]);
    api.updatePlanStatus.mockRejectedValue(new Error("Network Error"));
    show();
    fireEvent.click(await screen.findByText("Готово"));
    expect(await screen.findByText("Пройдено")).toBeTruthy();
    expect(useVisitQueue.getState().actions).toHaveLength(1);
    // Почему ждёт — словами, а не «ошибка».
    expect(await screen.findByText(/[Нн]ет связи/)).toBeTruthy();
  });
});

describe("деньги и показатели", () => {
  it("под ключом зарплаты лежит ответ целиком — экран «Зарплата» его и ждёт", async () => {
    const { client } = show();
    expect(await screen.findByText(/4.250.000/)).toBeTruthy();
    expect(client.getQueryData(["mySalary", "month"])).toEqual({ totalSalary: 4_250_000, breakdown: { fraudDeduction: 0 } });
  });

  it("два визита в один магазин — долг один", async () => {
    api.getPlans.mockResolvedValue([plan(1, { shopDebt: "700000" }), plan(2, { shopId: 101, shopDebt: "700000" }), plan(3, { shopDebt: "300000" })]);
    show();
    const head = (await screen.findByText("Долги на маршруте")).parentElement!;
    await waitFor(() => expect(head.textContent?.replace(/\D/g, "")).toBe("1000000"));
  });

  it("ни визитов, ни заказов — «нет данных», а не двойка", async () => {
    api.getAgentKpi.mockResolvedValue({ kpiScore: 0, kpiGrade: "F", totalPlans: 0, visitCompletionRate: 0, orderCount: 0, revenue: 0, returnRate: 0, debtCollectionRate: 0 });
    show();
    expect(await screen.findByText("Пока нет данных")).toBeTruthy();
    expect(screen.queryByText("F")).toBeNull();
    expect(screen.queryByText("Конверсия")).toBeNull();
  });

  it("мерчандайзера судят по визитам — остальных полос нет", async () => {
    api.getAgentKpi.mockResolvedValue({ kpiScore: 80, kpiGrade: "B", totalPlans: 10, visitCompletionRate: 80, orderCount: 0, revenue: 0, returnRate: 0, debtCollectionRate: 0, visitsOnly: true });
    show();
    expect(await screen.findByText("80")).toBeTruthy();
    expect(screen.queryByText("Конверсия")).toBeNull();
    expect(screen.queryByText("Без возвратов")).toBeNull();
  });

  it("показатели не загрузились — так и сказано, с повтором", async () => {
    api.getAgentKpi.mockRejectedValueOnce(new Error("Network Error"));
    show();
    expect(await screen.findByText("Показатели не загрузились")).toBeTruthy();
    api.getAgentKpi.mockResolvedValue({ kpiScore: 72, kpiGrade: "B", totalPlans: 10, visitCompletionRate: 80, orderCount: 5, revenue: 5_000_000, returnRate: 0, debtCollectionRate: 60 });
    fireEvent.click(screen.getAllByLabelText("Повторить").at(-1)!);
    expect(await screen.findByText("72")).toBeTruthy();
  });
});

describe("сначала ближайшие", () => {
  it("порядок меняется по нажатию и возвращается вторым", async () => {
    // Человек стоит у 41.3: ближе всего третья точка.
    api.getPlans.mockResolvedValue([plan(1), plan(2), plan(3)]);
    show();
    await screen.findByText("1 · следующий визит");
    const first = () => screen.getByText("1 · следующий визит").parentElement!.parentElement!.textContent;
    expect(first()).toContain("Точка 1");
    fireEvent.click(screen.getByTestId("plan-nearest"));
    await waitFor(() => expect(first()).toContain("Точка 3"));
    fireEvent.click(screen.getByTestId("plan-nearest"));
    await waitFor(() => expect(first()).toContain("Точка 1"));
  });
});
