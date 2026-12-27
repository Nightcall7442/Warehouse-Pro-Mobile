/**
 * Главная глазами каждой роли: что видно, что спрошено и чего не спрошено.
 *
 * Раньше это стерегли строки исходника (field-round-2, cash-screen,
 * courier-money-numbers, field-screens): «в файле есть enabled: sells».
 * Главная разъехалась по src/components/home, и проверяется теперь сам экран.
 *
 * Нарочные поломки: убрать enabled у myOrders — падает «мерчандайзер»; считать
 * долги по накладным — падает «магазины, а не строки»; вернуть `|| 1` в кольцо
 * статусов — падает «открытых заказов нет»; сравнивать createdAt.slice(0, 10)
 * — падает «сегодня по часам телефона» (в поясе Ташкента).
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
jest.mock("expo-router", () => ({
  Redirect: () => null,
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

import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuthStore } from "../store/auth";
import { useLangStore } from "../i18n";
import { useTrackStore } from "../store/tracking";
import { daysOfRange } from "../lib/sales-days";
import { officeAnswers } from "../__mocks__/office-answers";

const api = require("../api") as Record<string, jest.Mock>;
const digits = (id: string) => screen.getByTestId(id).textContent?.replace(/\D/g, "");
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 30)); });

function showHome(role: string) {
  useAuthStore.setState({ user: { id: 7, name: "Тест Тестов", role } as never, isLoading: false } as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const Home = require("../../app/(tabs)/index").default;
  return render(<QueryClientProvider client={client}><Home /></QueryClientProvider>);
}

/** «Сейчас» — своё у каждой проверки: взятое при загрузке файла, оно после полуночи оставалось вчерашним. */
let now = new Date();
const order = (over: object) => ({ id: 1, orderNumber: "ORD-1", shopName: "Навруз", total: "100000", status: "new", createdAt: now.toISOString(), ...over });
const debt = (shopId: number, remaining: string) => ({ orderId: shopId * 10 + remaining.length, orderNumber: "x", shopId, shopName: "м", remaining, total: remaining, paid: "0" });
const plan = (id: number, status: string) => ({ id, planDate: "2026-12-23", status, shopId: id, shopName: `Точка ${id}`, shopAddress: "улица", visitedAt: status === "visited" ? now.toISOString() : null });

beforeAll(() => { require("../../app/(tabs)/index"); }, 60_000);
beforeEach(async () => {
  now = new Date();
  // Маршрут откладывается на телефон — между проверками память должна быть чистой.
  await AsyncStorage.clear();
  mockRouter.push.mockClear();
  useLangStore.setState({ lang: "ru" });
  for (const name of ["getMyOrders", "getRevenueTrend", "getPlans", "getMyDebts", "listMyDeliveries", "getDashboardTrends", "getDashboardStatusBreakdown", "getDashboardActivity", "getSmartAlerts", "getActiveAnnouncements", "getMyVans"]) api[name].mockReset().mockResolvedValue([]);
  api.getNotificationCounts.mockReset().mockResolvedValue({ unread: 0 });
  api.getMyCash.mockReset().mockResolvedValue({ amount: 0, orders: 0, since: null });
  api.getVanStatus.mockReset().mockResolvedValue({ enabled: false });
  api.getReceivablesAging.mockReset().mockResolvedValue({ totalDebt: 0, debtorCount: 0, shops: [] });
  api.getCourierKpi.mockReset().mockResolvedValue({ delivered: 0 });
  officeAnswers(api);
});

describe("мерчандайзер", () => {
  it("видит визиты и не видит чужой работы — и не спрашивает её", async () => {
    showHome("merchandiser");
    expect(await screen.findByText("Визиты сегодня")).toBeTruthy();
    await settle();
    expect(api.getPlans).toHaveBeenCalled();
    for (const text of ["Новый заказ", "Мои заказы сегодня", "Динамика продаж", "Выручка за сегодня", "Штрих-код"]) expect(screen.queryByText(text)).toBeNull();
    for (const fn of ["getMyOrders", "getRevenueTrend", "getMyDebts", "getMyCash", "getVanStatus", "getReceivablesAging"]) expect(api[fn]).not.toHaveBeenCalled();
  });
});

describe("слежение выключено", () => {
  afterEach(() => useTrackStore.setState({ wants: null }));

  it.each(["agent", "merchandiser"])("%s: строка ведёт туда, где его включают", async role => {
    useTrackStore.setState({ wants: false });
    showHome(role);
    // Крупный шрифт на узком телефоне: ради этих слов строка и стоит, обрезать их нельзя.
    expect(getComputedStyle(await screen.findByText("Руководитель не видит вас на карте")).whiteSpace).not.toBe("nowrap");
    fireEvent.click(screen.getByTestId("tracking-off"));
    expect(mockRouter.push).toHaveBeenCalledWith("/(tabs)/gps");
  });

  it.each([true, null])("включено или ещё не прочитано (%s) — строки нет", async wants => {
    useTrackStore.setState({ wants });
    showHome("agent");
    await screen.findByText("Визиты сегодня");
    expect(screen.queryByTestId("tracking-off")).toBeNull();
  });
});

describe("агент", () => {
  it("долги: магазины, а не строки; сумма; дверь к списку", async () => {
    api.getMyDebts.mockResolvedValue([debt(1, "500"), debt(1, "1500"), debt(2, "3000")]);
    showHome("agent");
    const row = await screen.findByTestId("home-debts");
    expect(row.textContent).toContain("2 магазина");
    expect(row.textContent?.replace(/\s/g, "")).toContain("5000");
    fireEvent.click(row);
    expect(mockRouter.push).toHaveBeenCalledWith("/debts");
  });

  it("отказ по деньгам и счётчику главную не роняет", async () => {
    for (const fn of ["getMyDebts", "getMyCash", "getVanStatus", "getNotificationCounts", "getRevenueTrend"]) api[fn].mockRejectedValue(new Error("Network Error"));
    showHome("agent");
    expect(await screen.findByText("Визиты сегодня")).toBeTruthy();
    await settle();
    expect(screen.queryByTestId("home-debts")).toBeNull();
  });

  it("наличные видны, пока есть что сдавать", async () => {
    const first = showHome("agent");
    await waitFor(() => expect(api.getMyCash).toHaveBeenCalled());
    await settle();
    expect(screen.queryByTestId("home-cash-card")).toBeNull();
    first.unmount();
    api.getMyCash.mockResolvedValue({ amount: 2770000, orders: 2, since: null });
    showHome("agent");
    await screen.findByTestId("home-cash-card");
    expect(digits("home-cash-card")).toContain("2770000");
  });

  it("«сегодня» — по часам телефона: заказ сразу после полуночи в счёте, отменённый — нет", async () => {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 5);
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 50);
    api.getMyOrders.mockResolvedValue([
      order({ id: 1, createdAt: midnight.toISOString(), total: "700000" }),
      order({ id: 2, total: "50000", status: "delivered" }),
      order({ id: 3, total: "9000000", status: "cancelled" }),
      order({ id: 4, total: "4000000", createdAt: yesterday.toISOString() }),
    ]);
    const { container } = showHome("agent");
    await waitFor(() => expect(container.textContent?.replace(/\s/g, "")).toContain("Выручказасегодня750000сум"));
    expect(container.textContent?.replace(/\s/g, "")).toContain("Заказов2");
  });

  it("сбой связи — не «0 сум» и не «визитов нет»", async () => {
    api.getMyOrders.mockRejectedValue(new Error("Network Error"));
    api.getPlans.mockRejectedValue(new Error("Network Error"));
    showHome("agent");
    expect(await screen.findByText("Не удалось загрузить визиты")).toBeTruthy();
    expect(await screen.findByText("Нет связи — потяните вниз, чтобы обновить")).toBeTruthy();
    expect(screen.queryByText("На сегодня визитов нет")).toBeNull();
    expect(screen.queryByText("заказов ещё нет")).toBeNull();
  });

  it("маршрут показан вокруг следующей точки, а не первые пять", async () => {
    api.getPlans.mockResolvedValue([1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => plan(i, i <= 6 ? "visited" : "planned")));
    showHome("agent");
    expect(await screen.findByText("Точка 7")).toBeTruthy();
    expect(screen.getByText("Следующий")).toBeTruthy();
    expect(screen.queryByText("Точка 1")).toBeNull();
    fireEvent.click(screen.getByText("Точка 7"));
    expect(mockRouter.push).toHaveBeenCalledWith("/shop/7");
  });
});

describe("курьер", () => {
  it("довезённое — из показателя за сегодня, а не из списка", async () => {
    api.getCourierKpi.mockResolvedValue({ delivered: 5 });
    api.listMyDeliveries.mockResolvedValue([
      { id: 1, orderNumber: "A", shopName: "Навруз", deliveryStatus: "assigned" },
      { id: 2, orderNumber: "B", shopName: "Оила", deliveryStatus: "out_for_delivery" },
      { id: 3, orderNumber: "C", shopName: "Барака", deliveryStatus: "delivered" },
    ]);
    const { container } = showHome("courier");
    await waitFor(() => expect(container.textContent).toContain("5 из 7"));
    expect(api.getCourierKpi).toHaveBeenCalledWith("today");
    expect(container.textContent).toContain("Осталось 2");
  });

  it("сбой связи — не «доставок пока нет»; наличные на месте", async () => {
    api.listMyDeliveries.mockRejectedValue(new Error("Network Error"));
    api.getMyCash.mockResolvedValue({ amount: 90000, orders: 1, since: null });
    showHome("courier");
    expect(await screen.findByText("Не удалось загрузить доставки")).toBeTruthy();
    expect(screen.queryByText("Доставок пока нет")).toBeNull();
    expect(await screen.findByTestId("home-cash-card")).toBeTruthy();
    expect(api.getMyDebts).not.toHaveBeenCalled();
  });
});

describe("начальник", () => {
  it("долги всей фирмы ведут на список; просроченное названо", async () => {
    api.getReceivablesAging.mockResolvedValue({ totalDebt: 900, debtorCount: 1, buckets: { d0_7: 0, d8_30: 0, d31_60: 900, d60plus: 0 }, unattributed: 0, shops: [{ shopId: 1, shopName: "м", debt: 900, buckets: { d0_7: 0, d8_30: 0, d31_60: 900, d60plus: 0 }, unattributed: 0, oldestDays: 40 }] });
    showHome("ceo");
    const row = await screen.findByTestId("home-debtors");
    expect(row.textContent).toContain("старше месяца");
    fireEvent.click(row);
    expect(mockRouter.push).toHaveBeenCalledWith("/debtors");
    // Чужие деньги директор не спрашивает.
    for (const fn of ["getMyCash", "getMyDebts", "getVanStatus"]) expect(api[fn]).not.toHaveBeenCalled();
  });

  it("открытых заказов нет — так и сказано, а не «1 заказ»", async () => {
    showHome("supervisor");
    expect(await screen.findByText("Открытых заказов нет")).toBeTruthy();
    expect(api.getVanStatus).toHaveBeenCalled();
  });

  it("сбой связи — не пустая сводка", async () => {
    for (const fn of ["getDashboardTrends", "getDashboardStatusBreakdown", "getDashboardActivity"]) api[fn].mockRejectedValue(new Error("Network Error"));
    showHome("ceo");
    for (const text of ["Не удалось загрузить продажи", "Не удалось загрузить статусы заказов", "Не удалось загрузить заказы"]) expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByText("Заказов пока нет")).toBeNull();
  });
});

describe("общее", () => {
  it.each(["agent", "merchandiser", "supervisor", "ceo", "operator", "courier"])("колокол с числом — у роли %s", async (role) => {
    api.getNotificationCounts.mockResolvedValue({ unread: 12 });
    showHome(role);
    fireEvent.click(await screen.findByLabelText("Уведомления: 12"));
    expect(screen.getByText("9+")).toBeTruthy();
    expect(mockRouter.push).toHaveBeenCalledWith("/notifications");
  });

  it.each(["agent", "merchandiser", "supervisor", "ceo", "operator", "courier"])("вышла новая версия — строка у роли %s", async (role) => {
    const { useUpdates } = require("expo-updates") as { useUpdates: jest.Mock };
    useUpdates.mockReturnValue({ isUpdateAvailable: true, isUpdatePending: true, downloadedUpdate: { manifest: { extra: { expoClient: { version: "9.9.9" } } } } });
    showHome(role);
    expect((await screen.findByTestId("update-ready")).textContent).toContain("Вышла версия 9.9.9");
    useUpdates.mockReturnValue({ isUpdateAvailable: false, isUpdatePending: false });
  });
});

describe("дни периода", () => {
  const at = new Date(2026, 11, 23, 15, 0);
  const points = [{ date: "2026-12-01", orderCount: 2, revenue: "100" }, { date: "2026-12-20", orderCount: 4, revenue: "300.50" }];
  it("30 дней — это тридцать столбиков, а не последние семь точек ответа", () => {
    const days = daysOfRange(points, "30d", at);
    expect(days).toHaveLength(30);
    expect(days.reduce((acc, d) => acc + d.sum, 0)).toBe(400.5);
    expect(days[29].at.getDate()).toBe(23);
  });
  it("день без заказов — ноль на своём месте; месяц — с первого числа", () => {
    expect(daysOfRange(points, "7d", at).map(d => d.sum)).toEqual([0, 0, 0, 300.5, 0, 0, 0]);
    const month = daysOfRange(points, "month", at);
    expect(month).toHaveLength(23);
    expect(month[0]).toMatchObject({ sum: 100, orders: 2 });
  });
});
