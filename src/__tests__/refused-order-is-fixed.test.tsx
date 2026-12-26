/**
 * Заказ, который сервер не принял: видно, что в нём, и его исправляют, а не набирают заново.
 *
 * Было: «Повторить» и «Удалить из очереди» — а какие двадцать товаров внутри, экран
 * не показывал. Агент удалял заказ и вспоминал его у прилавка.
 */
const mockRouteParams: Record<string, string> = {};
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => {
  const { useEffect } = require("react");
  return {
    useRouter: () => mockRouter, useLocalSearchParams: () => mockRouteParams, usePathname: () => "/",
    useFocusEffect: (effect: () => (() => void) | void) => useEffect(effect, [effect]),
  };
});
jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  createOrder: jest.fn(), getProducts: jest.fn(), getAvailableShops: jest.fn(), getRepeatDraft: jest.fn(async () => null),
}));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../store/recentShops", () => ({ getRecentShopIds: jest.fn(async () => []), addRecentShop: jest.fn(async () => {}) }));

import React from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import NewOrderScreen from "../../app/order/new";
import UnsentScreen from "../../app/unsent";
import * as api from "../api";
import { useCartStore } from "../store/cart";
import { useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";
import { useToastStore } from "../store/toast";
import { useVisitQueue } from "../store/visit-queue";
import { flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const apiMock = api as unknown as Record<string, jest.Mock>;
const SUGAR = { id: 7, name: "Сахар 1 кг", unitPrice: "9000.00", available: "8.000", unit: "kg", tiers: null };
const LINE = { productId: 7, name: "Сахар 1 кг", unitPrice: 9000, quantity: "12", discount: "0", available: 100, unit: "kg" };
const WHY = "Недостаточно «Сахар 1 кг»: осталось 8";
/** Завтра в полдень: «через 26 часов» поздним вечером — уже послезавтра. */
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(12, 0, 0, 0); return d.toISOString(); };
/** Своё у каждой проверки: взятое при загрузке файла, после полуночи оно указывало на сегодня. */
let TOMORROW = tomorrow();

/** Запись очереди: набрана без связи, сервер её потом не принял. */
const refused = (over: object = {}, input: object = {}) => ({
  id: "o1", ownerId: 1, synced: false, status: "failed", failure: "refused", retryable: false, error: WHY, shopName: "Лавка у моста", quotedTotal: 108000,
  createdAt: new Date(Date.now() - 5 * 3_600_000).toISOString(), lines: [LINE],
  input: { shopId: 5, idempotencyKey: "ключ", paymentMethod: "debt", notes: "Вход со двора", promisedDeliveryAt: TOMORROW, items: [{ productId: 7, quantity: 12, unitPrice: 9000, discount: 0 }], ...input },
  ...over,
});
const queue = (...orders: object[]) => useOfflineStore.setState({ orders: orders as never });
const queued = () => useOfflineStore.getState().orders;
const toast = () => useToastStore.getState().toast?.message.replace(/\s/g, " ") ?? "";
const drafts = async () => (await AsyncStorage.getAllKeys()).filter(k => k.startsWith("order_draft")).sort();
async function fix(id = "o1") {
  Object.assign(mockRouteParams, { fix: id });
  const view = showScreen(<NewOrderScreen />);
  await settle();
  return view;
}
async function confirm() {
  fireEvent.click(screen.getByTestId("order-submit"));
  await settle();
}

let alert: jest.SpyInstance;
beforeEach(async () => {
  TOMORROW = tomorrow();
  jest.clearAllMocks();
  await AsyncStorage.clear();
  for (const k of Object.keys(mockRouteParams)) delete mockRouteParams[k];
  signIn("agent");
  apiMock.getProducts.mockResolvedValue([SUGAR]);
  apiMock.getAvailableShops.mockResolvedValue([{ id: 5, name: "Лавка у моста", city: "Хива" }]);
  useCartStore.setState({ carts: {} });
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  useVisitQueue.setState({ actions: [], loaded: true, syncing: false });
  useShopQueue.setState({ shops: [], loaded: true, syncing: false });
  useToastStore.setState({ toast: null });
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => alert.mockRestore());

describe("«Не отправлено»", () => {
  it("«Исправить» — у непринятого, рядом с «Повторить» и удалением", () => {
    queue(refused());
    showScreen(<UnsentScreen />);
    expect(screen.getByText("Повторить")).toBeTruthy();
    expect(screen.getByLabelText("Удалить из очереди")).toBeTruthy();
    // Рядом со строкой, а не внутри: вложенную кнопку чтение с экрана не видит.
    expect(screen.getByTestId("queued-o1").contains(screen.getByTestId("fix-o1"))).toBe(false);
    fireEvent.click(screen.getByTestId("fix-o1"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/order/new", params: { fix: "o1" } });
  });

  it("нажали строку — видно, что в заказе: причина, товары, сумма, оплата, срок и примечание", () => {
    queue(refused());
    showScreen(<UnsentScreen />);
    fireEvent.click(screen.getByTestId("queued-o1"));
    const window = within(screen.getByTestId("queued-order"));
    expect(screen.getByTestId("queued-why").textContent).toBe(WHY);
    expect(flat(screen.getByTestId("queued-goods"))).toMatch(/Сахар1кг12кг×9000сум108000сумИтого108000сум/);
    expect(window.getByText("Долг")).toBeTruthy();
    expect(window.getByText(/^завтра/i)).toBeTruthy();
    expect(window.getByText("Вход со двора")).toBeTruthy();
    fireEvent.click(screen.getByTestId("queued-fix"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/order/new", params: { fix: "o1" } });
  });

  it("ждущий связи уйдёт сам: посмотреть можно, исправлять нечего", () => {
    queue(refused({ status: "failed", failure: "offline", retryable: true, error: "Network Error" }));
    showScreen(<UnsentScreen />);
    expect(screen.queryByTestId("fix-o1")).toBeNull();
    fireEvent.click(screen.getByTestId("queued-o1"));
    expect(screen.getByTestId("queued-goods")).toBeTruthy();
    expect(screen.queryByTestId("queued-fix")).toBeNull();
  });
});

describe("страница исправления", () => {
  it("открывается со всем, что набрано, и с причиной; уходит тем же заказом, и второго в очереди нет", async () => {
    queue(refused());
    apiMock.createOrder.mockResolvedValue({ id: 900, total: 72000 });
    await fix();
    expect(screen.getByText("Исправить заказ")).toBeTruthy();
    expect(within(screen.getByTestId("fix-why")).getByText(WHY)).toBeTruthy();
    // На складе восемь — и это видно до отправки.
    expect(screen.getByTestId("order-blocked").textContent).toContain("на складе 8");
    for (let k = 0; k < 4; k++) fireEvent.click(screen.getByTestId("line-minus-7"));
    await confirm();
    expect(apiMock.createOrder).toHaveBeenCalledTimes(1);
    expect(apiMock.createOrder.mock.calls[0][0]).toMatchObject({
      shopId: 5, idempotencyKey: "ключ", paymentMethod: "debt", notes: "Вход со двора", promisedDeliveryAt: TOMORROW, items: [{ productId: 7, quantity: 8 }],
    });
    expect(queued().filter(o => !o.synced)).toEqual([]);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("связи снова нет — в очереди один заказ, исправленный", async () => {
    queue(refused());
    apiMock.createOrder.mockRejectedValue(new Error("Network Error"));
    await fix();
    for (let k = 0; k < 4; k++) fireEvent.click(screen.getByTestId("line-minus-7"));
    await confirm();
    expect(queued()).toHaveLength(1);
    expect(queued()[0]).toMatchObject({ failure: "offline", input: { idempotencyKey: "ключ", items: [{ quantity: 8 }] }, lines: [{ name: "Сахар 1 кг", quantity: "8" }] });
    // Взятый пять часов назад таким и остаётся: по этому времени считают день.
    expect(Date.now() - Date.parse(queued()[0].createdAt)).toBeGreaterThan(4 * 3_600_000);
  });

  it("ушли, ничего не тронув, — заказ лежит, как лежал, черновика и сообщений нет", async () => {
    queue(refused());
    const view = await fix();
    view.unmount();
    await settle();
    expect(queued()).toMatchObject([{ id: "o1", error: WHY, lines: [{ quantity: "12" }] }]);
    expect(await drafts()).toEqual([]);
    expect(toast()).toBe("");
  });

  it("ушли на полпути — правки ждут, и следующий раз начинается с них; начатый в тот же магазин заказ цел", async () => {
    queue(refused());
    const other = JSON.stringify({ shop: { id: 5, name: "Лавка у моста" }, lines: [{ ...LINE, quantity: "3" }], notes: "", paymentMethod: "cash", orderKey: "другой", savedAt: Date.now() });
    await AsyncStorage.setItem("order_draft:1:5", other);
    const view = await fix();
    fireEvent.click(screen.getByTestId("line-minus-7"));
    view.unmount();
    await waitFor(() => expect(toast()).toBe("Правки сохранены. Заказ остался в «Не отправлено»."));
    expect(await drafts()).toEqual(["order_draft:1:5", "order_draft:1:ключ"]);
    expect(await AsyncStorage.getItem("order_draft:1:5")).toBe(other);
    await fix();
    // Без вопроса «Продолжить черновик?»: это тот же заказ.
    expect(alert).not.toHaveBeenCalled();
    expect(flat(screen.getByTestId("order-check"))).toContain("взаказе11");
  });

  it("отказали ещё раз — новая причина на странице, а исправленный заказ остаётся в «Не отправлено»", async () => {
    queue(refused({}, { items: [{ productId: 7, quantity: 5, unitPrice: 9000, discount: 0 }] }));
    useOfflineStore.setState({ orders: [{ ...queued()[0], lines: [{ ...LINE, quantity: "5" }] }] });
    apiMock.createOrder.mockRejectedValue(Object.assign(new Error("Магазин закрыт"), { serverRejected: true, forHumans: true }));
    const view = await fix();
    fireEvent.click(screen.getByTestId("line-minus-7"));
    await confirm();
    expect(toast()).toBe("Магазин закрыт");
    expect(within(screen.getByTestId("fix-why")).getByText("Магазин закрыт")).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(queued()).toMatchObject([{ status: "failed", retryable: false, error: "Магазин закрыт", input: { idempotencyKey: "ключ", items: [{ quantity: 4 }] } }]);
    view.unmount();
    await waitFor(() => expect(toast()).toBe("Правки сохранены. Заказ остался в «Не отправлено»."));
    expect(queued()).toHaveLength(1);
  });

  it("правки начаты, а заказ приняли или удалили без них — досылать их нечем", async () => {
    const half = JSON.stringify({ shop: { id: 5, name: "Лавка у моста" }, lines: [{ ...LINE, quantity: "3" }], notes: "", paymentMethod: "cash", orderKey: "ключ", savedAt: Date.now() });
    for (const end of ["retry", "remove"] as const) {
      queue(refused());
      await AsyncStorage.setItem("order_draft:1:ключ", half);
      apiMock.createOrder.mockResolvedValue({ id: 900, total: 108000 });
      await useOfflineStore.getState()[end]("o1");
      await settle();
      expect(await drafts()).toEqual([]);
    }
  });

  it("магазин заказа сам не принят — подтвердить нельзя, пока не выбран другой", async () => {
    queue(refused({ error: undefined, status: "pending", retryable: undefined }, { shopId: -7 }));
    useShopQueue.setState({ shops: [{ localId: -7, ownerId: 1, synced: false, status_: "failed", retryable: false, input: { name: "Лавка у моста", idempotencyKey: "м" }, createdAt: "" }] as never });
    apiMock.getProducts.mockResolvedValue([{ ...SUGAR, available: "100.000" }]);
    await fix();
    expect(screen.getByTestId("order-blocked").textContent).toBe("Этот магазин сервер не принял — выберите другой");
    await confirm();
    expect(apiMock.createOrder).not.toHaveBeenCalled();
  });

  it("запись прежней сборки — без названий: их даёт каталог; прошедший срок не подставлен", async () => {
    queue(refused({ lines: undefined }, { promisedDeliveryAt: new Date(Date.now() - 3_600_000).toISOString() }));
    apiMock.getProducts.mockResolvedValue([{ ...SUGAR, available: "100.000" }]);
    apiMock.createOrder.mockResolvedValue({ id: 900, total: 108000 });
    await fix();
    expect(screen.getByText("Сахар 1 кг")).toBeTruthy();
    await confirm();
    expect(apiMock.createOrder.mock.calls[0][0].promisedDeliveryAt).toBeUndefined();
    expect(apiMock.createOrder.mock.calls[0][0].items).toMatchObject([{ productId: 7, quantity: 12 }]);
  });

  it("чужой заказ на общем телефоне не открывается", async () => {
    queue(refused({ ownerId: 2 }));
    await fix();
    expect(screen.queryByText("Сахар 1 кг")).toBeNull();
    expect(screen.queryByText("Исправить заказ")).toBeNull();
  });
});
