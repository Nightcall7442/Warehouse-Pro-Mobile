/**
 * Карточка магазина: долг и лимит, что можно сделать, последние заказы.
 *
 * Было: пять плашек «ТЕКУЩИЙ ДОЛГ», «Кредитный лимит», «Из них просрочено» — а
 * сколько ещё можно взять в долг, человек считал сам; позвонить и поехать —
 * только нажав на строку с номером; что магазин брал в прошлый раз, не было
 * видно вовсе.
 *
 * Нарочные поломки: свободный остаток считать без долга — падает «свободно»;
 * не отбирать заказы магазина — «только этого магазина»; супервайзера не
 * считать офисом — «все заказы магазина»; «Заказ» закрытому магазину —
 * «закрытый»; пустой телефон не ведёт в правку — «не записан».
 */
const mockRoute: Record<string, string> = { id: "5" };
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
jest.mock("expo-router", () => ({ get router() { return mockRouter; }, useRouter: () => mockRouter, useLocalSearchParams: () => mockRoute, usePathname: () => "/", useFocusEffect: jest.fn() }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => {}), selectionAsync: jest.fn(async () => {}), notificationAsync: jest.fn(async () => {}), ImpactFeedbackStyle: {}, NotificationFeedbackType: {},
}));
jest.mock("../hooks/useToday", () => ({ useToday: () => "2026-12-24" }));
jest.mock("../lib/outside", () => ({ callPhone: jest.fn(), openMap: jest.fn() }));
jest.mock("../api", () => {
  const fns: Record<string, jest.Mock> = { getShopLight: jest.fn(async () => null) };
  return new Proxy(fns, { get(target, name: string) { if (name === "__esModule") return true; if (name === "API_BASE") return "https://test.local"; return (target[name] ??= jest.fn(async () => [])); } });
});

import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, within } from "@testing-library/react";
import ShopScreen from "../../app/shop/[id]";
import { flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";
import { useLangStore } from "../i18n";
import { callPhone, openMap } from "../lib/outside";
import { useDebtQueue } from "../store/debt-queue";
import { useToastStore } from "../store/toast";
import { useVisitQueue } from "../store/visit-queue";

const api = require("../api") as Record<string, jest.Mock>;
const SHOP = { id: 5, name: "Хумо", ownerName: "Азиз", phone: "+998915551000", city: "Ургенч", district: "Марказ", address: "Мира, 4", debt: "850000.00", status: "active", notes: "", territoryId: 2, territoryName: "Центр", gpsLat: "41.55", gpsLng: "60.63" };
const LIGHT = { shopId: 5, color: "yellow", reasons: [], debt: 850_000, overdue: 0, oldestOverdueDays: 0, graceDays: 7, holdsOrders: false, creditLimit: 1_000_000, avgCheck: null, avgCheckOrders: 0, daysSinceOrder: null, usualIntervalDays: null, lastNoOrder: null };
const debt = (orderId: number, remaining: number, over: object = {}) => ({
  orderId, orderNumber: `ORD-${orderId}`, paymentMethod: "debt", status: "delivered", createdAt: "2026-12-12T06:00:00.000Z", shopId: 5, shopName: "Хумо", shopPhone: null, shopAddress: null,
  total: remaining.toFixed(2), paid: "0.00", returned: "0.00", owed: remaining.toFixed(2), inHand: "0.00", remaining: remaining.toFixed(2), ...over,
});
const order = (id: number, shopId: number, over: object = {}) => ({ id, orderNumber: `ORD-${id}`, shopId, shopName: "Хумо", total: String(id * 1000), status: "delivered", createdAt: `2026-12-${String(id).padStart(2, "0")}T06:00:00.000Z`, ...over });
const toast = () => useToastStore.getState().toast?.message ?? "";
const offline = () => new Error("Network Error");
const actions = () => ["Новый заказ", "Принять оплату", "Позвонить", "Маршрут"].filter(name => screen.queryByRole("button", { name }));
const rows = () => within(screen.getByTestId("shop-orders")).getAllByTestId(/^shop-order-\d+$/).map(r => Number(r.getAttribute("data-testid")!.split("-").at(-1)));

async function open(shop: object = {}, role = "agent") {
  signIn(role, { id: 7 });
  api.getShop.mockResolvedValue({ ...SHOP, ...shop });
  const view = showScreen(<ShopScreen />);
  await screen.findByRole("heading", { name: "Хумо" });
  await settle();
  return view;
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  useLangStore.setState({ lang: "ru" });
  useToastStore.setState({ toast: null } as never);
  useDebtQueue.setState({ payments: [], loaded: true });
  useVisitQueue.setState({ actions: [], loaded: true });
  api.getShopLight.mockReset().mockResolvedValue(LIGHT);
  api.getMyDebts.mockReset().mockResolvedValue([]);
  api.getMyOrders.mockReset().mockResolvedValue([]);
  api.getCompanyOrders.mockReset().mockResolvedValue({ data: [], total: 0 });
  api.getPlans.mockReset().mockResolvedValue([]);
});

describe("долг", () => {
  it("сколько должен, какой лимит и сколько ещё свободно — одной строкой", async () => {
    await open();
    expect(flat(screen.getByTestId("shop-debt"))).toContain("Долгмагазина850000сум");
    expect(flat(screen.getByTestId("shop-terms"))).toBe("Лимит1000000·свободно150000·отсрочка7дней");
  });

  it("сверх лимита и просрочка названы словами и на плашке, и в строке", async () => {
    api.getShopLight.mockResolvedValue({ ...LIGHT, creditLimit: 500_000, graceDays: 1 });
    const first = await open();
    expect(screen.getByText("сверх лимита")).toBeTruthy();
    expect(flat(screen.getByTestId("shop-terms"))).toBe("Лимит500000·сверхнего350000·отсрочка1день");
    first.unmount();
    api.getShopLight.mockResolvedValue({ ...LIGHT, overdue: 300_000, oldestOverdueDays: 3 });
    await open();
    expect(screen.getByText("просрочено 3 дня")).toBeTruthy();
  });

  it("без лимита — так и сказано; светофор не ответил — о лимите молчим", async () => {
    api.getShopLight.mockResolvedValue({ ...LIGHT, creditLimit: null, graceDays: 0 });
    const first = await open();
    expect(screen.getByTestId("shop-terms").textContent).toBe("Без лимита");
    first.unmount();
    api.getShopLight.mockResolvedValue(null);
    await open({ debt: "0" });
    expect(screen.getByText("Долга нет")).toBeTruthy();
    expect(screen.queryByTestId("shop-terms")).toBeNull();
  });

  it("агенту — его часть и то, что уже взято; оттуда же принимают деньги", async () => {
    api.getMyDebts.mockResolvedValue([debt(1, 650_000, { inHand: "200000.00" }), debt(2, 90_000, { shopId: 8 })]);
    await open();
    expect(flat(screen.getByTestId("shop-collect"))).toBe("Повашимзаказам650000");
    expect(flat(screen.getByTestId("shop-debt"))).toContain("Взято,ждёткассы200000");
    fireEvent.click(screen.getByTestId("shop-collect"));
    expect(within(await screen.findByTestId("collect-window")).getByText("ORD-1")).toBeTruthy();
    expect(screen.queryByText("ORD-2")).toBeNull();
  });
});

describe("что можно сделать", () => {
  it("заказ открывается сразу на этот магазин; звонок и дорога — в одно касание", async () => {
    await open();
    expect(actions()).toEqual(["Новый заказ", "Принять оплату", "Позвонить", "Маршрут"]);
    fireEvent.click(screen.getByRole("button", { name: "Новый заказ" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/order/new", params: { shopId: "5", shopName: "Хумо" } });
    fireEvent.click(screen.getByRole("button", { name: "Позвонить" }));
    expect(callPhone).toHaveBeenCalledWith("+998915551000");
    fireEvent.click(screen.getByRole("button", { name: "Маршрут" }));
    expect((openMap as jest.Mock).mock.calls[0][0]).toContain("41.55");
  });

  it("закрытый магазин заказов не принимает; без долга и оплату брать не за что", async () => {
    await open({ status: "inactive", debt: "0" });
    expect(screen.getByText("Неактивен")).toBeTruthy();
    expect(actions()).toEqual(["Позвонить", "Маршрут"]);
  });

  it("мерчандайзер заказов не берёт: ни кнопки, ни светофора, ни чужих заказов", async () => {
    await open({}, "merchandiser");
    expect(actions()).toEqual(["Позвонить", "Маршрут"]);
    expect(api.getShopLight).not.toHaveBeenCalled();
    expect(screen.queryByText("Последние заказы")).toBeNull();
  });

  it("долг не по своим заказам — кнопка объясняет, а не молчит", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Принять оплату" }));
    expect(toast()).toBe("По вашим заказам долга нет — этот долг принимает офис");
    expect(screen.queryByTestId("collect-window")).toBeNull();
  });

  it("всё уже взято — второй раз не просим; долги не загрузились — сказано почему", async () => {
    api.getMyDebts.mockResolvedValue([debt(1, 0, { inHand: "850000.00" })]);
    const first = await open();
    fireEvent.click(screen.getByRole("button", { name: "Принять оплату" }));
    expect(toast()).toBe("По вашим заказам всё взято — деньги ждут кассы");
    first.unmount();
    await AsyncStorage.clear();
    api.getMyDebts.mockRejectedValue(offline());
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Принять оплату" }));
    expect(toast()).toMatch(/Нет связи/);
  });

  it("телефон и место не записаны — видно, и нажатие открывает правку", async () => {
    await open({ phone: null, gpsLat: null, gpsLng: null, address: "", city: "" });
    expect(actions()).toEqual(["Новый заказ", "Принять оплату"]);
    fireEvent.click(screen.getByText("не записан"));
    expect(await screen.findByTestId("shop-editing")).toBeTruthy();
  });
});

describe("визит", () => {
  it("отмечен сегодня — видно, в котором часу; назначен — «Визит сегодня»; чужой магазин не в счёт", async () => {
    const plan = (over: object) => ({ id: 1, planDate: "2026-12-24", status: "planned", shopId: 5, visitedAt: null, ...over });
    api.getPlans.mockResolvedValue([plan({ shopId: 6, status: "visited", visitedAt: "2026-12-24T03:00:00.000Z" }), plan({ id: 2 })]);
    const first = await open();
    expect(screen.getByText("Визит сегодня")).toBeTruthy();
    first.unmount();
    api.getPlans.mockResolvedValue([plan({ id: 2, status: "visited", visitedAt: new Date(2026, 11, 24, 9, 40).toISOString() })]);
    await open();
    expect(screen.getByText("Посещён сегодня 09:40")).toBeTruthy();
    expect(screen.queryByText("Визит сегодня")).toBeNull();
  });
});

describe("последние заказы", () => {
  it("агент видит свои и только этого магазина, новые сверху; нажатие открывает заказ", async () => {
    api.getMyOrders.mockResolvedValue([order(3, 5), order(9, 6), order(20, 5, { status: "pending" }), order(11, 5), order(4, 5)]);
    await open();
    expect(rows()).toEqual([20, 11, 4]);
    expect(within(screen.getByTestId("shop-order-20")).getByText("Ждёт офиса")).toBeTruthy();
    expect(screen.getByTestId("shop-order-20").textContent).toContain("20 декабря · ORD-20");
    fireEvent.click(screen.getByText("Показать ещё 1"));
    expect(rows()).toEqual([20, 11, 4, 3]);
    fireEvent.click(screen.getByTestId("shop-order-11"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "11" } });
    expect(api.getCompanyOrders).not.toHaveBeenCalled();
  });

  it.each(["ceo", "operator", "supervisor"])("%s видит все заказы магазина и сколько их всего", async role => {
    api.getCompanyOrders.mockResolvedValue({ data: [order(20, 5, { shopName: null }), order(11, 5)], total: 57 });
    await open({}, role);
    expect(api.getCompanyOrders).toHaveBeenCalledWith(expect.objectContaining({ shopId: 5 }));
    expect(rows()).toEqual([20, 11]);
    expect(screen.getByText("57")).toBeTruthy();
    expect(api.getMyOrders).not.toHaveBeenCalled();
    expect(api.getMyDebts).not.toHaveBeenCalled();
  });

  it("не загрузились — так и сказано, а не «заказов не было»; не было — тоже сказано", async () => {
    api.getMyOrders.mockRejectedValue(offline());
    const first = await open();
    expect(screen.getByText("Заказы не загрузились")).toBeTruthy();
    expect(screen.queryByText("Ваших заказов здесь ещё не было")).toBeNull();
    first.unmount();
    api.getMyOrders.mockResolvedValue([order(9, 6)]);
    await open();
    expect(screen.getByText("Ваших заказов здесь ещё не было")).toBeTruthy();
  });
});
