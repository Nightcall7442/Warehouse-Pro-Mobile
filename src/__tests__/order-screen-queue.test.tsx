/**
 * Экран заказа: отправка, черновик и корзина.
 *
 * Было: ответ сервера ждали две минуты, и закрытое в это время приложение уносило
 * заказ с собой; черновик был один на все магазины; а любой отправленный заказ
 * опустошал корзину каталога, даже набранный мимо неё для другого магазина.
 */
const mockRouteParams: Record<string, string> = {};
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
/** Кто следит, впереди ли экран: закрыть его другим и вернуть можно из проверки. */
const mockScreens = new Set<{ blur: () => void; focus: () => void }>();
const coverScreen = () => act(() => mockScreens.forEach(s => s.blur()));
const uncoverScreen = () => act(() => mockScreens.forEach(s => s.focus()));
jest.mock("expo-router", () => {
  const { useEffect } = require("react");
  return {
    useRouter: () => mockRouter,
    useLocalSearchParams: () => mockRouteParams,
    useFocusEffect: (effect: () => (() => void) | void) => useEffect(() => {
      let leave = effect();
      const watcher = { blur: () => { leave?.(); leave = undefined; }, focus: () => { leave = effect(); } };
      mockScreens.add(watcher);
      return () => { mockScreens.delete(watcher); leave?.(); };
    }, [effect]),
  };
});
jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  createOrder: jest.fn(), getProducts: jest.fn(), getAvailableShops: jest.fn(), getRepeatDraft: jest.fn(async () => null),
}));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("expo-camera", () => ({ CameraView: "CameraView", useCameraPermissions: () => [{ granted: true }, jest.fn()] }));
jest.mock("../store/recentShops", () => ({ getRecentShopIds: jest.fn(async () => []), addRecentShop: jest.fn(async () => {}) }));

import React from "react";
import { Alert, BackHandler, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import NewOrderScreen from "../../app/order/new";
import * as api from "../api";
import { useHardwareBack } from "../hooks/useHardwareBack";
import { useCartStore } from "../store/cart";
import { useOfflineStore } from "../store/offline";
import { useToastStore } from "../store/toast";
import { settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const apiMock = api as unknown as Record<string, jest.Mock>;
const SUGAR = { id: 7, name: "Сахар 1 кг", unitPrice: "9000.00", available: "100.000", unit: "kg", tiers: null };
const LINE = { productId: 7, name: "Сахар 1 кг", unitPrice: 9000, quantity: "12", discount: "0", available: 100 };
const refusal = (text: string) => Object.assign(new Error(text), { serverRejected: true, forHumans: true });
const toast = () => useToastStore.getState().toast?.message.replace(/\s/g, " ") ?? "";
const drafts = async () => (await AsyncStorage.getAllKeys()).filter(k => k.startsWith("order_draft")).sort();
const cart = () => useCartStore.getState().carts[1] ?? [];

let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  for (const k of Object.keys(mockRouteParams)) delete mockRouteParams[k];
  signIn("agent");
  apiMock.getProducts.mockResolvedValue([SUGAR]);
  apiMock.getAvailableShops.mockResolvedValue([{ id: 5, name: "Лавка", city: "Хива" }]);
  useCartStore.setState({ carts: {} });
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  useToastStore.setState({ toast: null });
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => alert.mockRestore());

/** Заказ из корзины каталога: магазин и товары известны — сразу проверка. */
function fromCart(lines: object[] = [LINE]) {
  useCartStore.setState({ carts: { 1: lines } } as never);
  Object.assign(mockRouteParams, { fromCart: "1", shopId: "5", shopName: "Лавка" });
  return showScreen(<NewOrderScreen />);
}
const press = (text: string) => fireEvent.click(screen.getByText(text));
async function confirm() {
  press("Подтвердить заказ");
  await settle();
}
/** Черновик, оставленный у прилавка. */
const leave = (shopId: number, name: string, over: object = {}) => AsyncStorage.setItem(`order_draft:1:${shopId}`, JSON.stringify({
  shop: { id: shopId, name }, lines: [LINE], notes: "", paymentMethod: "cash", promisedAt: null, orderKey: `ключ-${shopId}`, savedAt: Date.now(), ...over,
}));
const choose = (text: string) => act(() => {
  const buttons = alert.mock.calls.at(-1)?.[2] as { text: string; onPress?: () => void }[];
  buttons.find(b => b.text === text)?.onPress?.();
});

describe("отправка", () => {
  it("принят — экран закрыт, корзина, из которой он набран, пуста, черновика нет", async () => {
    apiMock.createOrder.mockResolvedValue({ id: 900, total: 117000 });
    const view = fromCart();
    fireEvent.click(await screen.findByTestId("line-plus-7"));
    await confirm();
    expect(apiMock.createOrder.mock.calls[0][0]).toMatchObject({ shopId: 5, items: [{ productId: 7, quantity: 13 }], recordedAt: expect.any(String), idempotencyKey: expect.any(String) });
    expect(toast()).toBe("Заказ создан!");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(cart()).toEqual([]);
    // Экран ушёл: набранное легло бы черновиком, и тот же заказ предложили бы ещё раз.
    view.unmount();
    await settle();
    expect(await drafts()).toEqual([]);
  });

  it("нет связи — сказано, что уйдёт сам; заказ в очереди, экран закрыт", async () => {
    apiMock.createOrder.mockRejectedValue(new Error("Network Error"));
    fromCart();
    await confirm();
    expect(toast()).toMatch(/^Нет связи — заказ сохранён и уйдёт сам\./);
    expect(useOfflineStore.getState().orders).toMatchObject([{ shopName: "Лавка", quotedTotal: 108000, failure: "offline" }]);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("сервер отказал — набранное на экране и снова черновик; причина его словами; в очереди пусто", async () => {
    apiMock.createOrder.mockRejectedValue(refusal("Недостаточно товара на складе"));
    fromCart();
    await confirm();
    expect(toast()).toBe("Недостаточно товара на складе");
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(screen.getByText("Подтвердить заказ")).toBeTruthy();
    expect(cart()).toHaveLength(1);
    expect(useOfflineStore.getState().orders).toEqual([]);
    await waitFor(async () => expect(await drafts()).toEqual(["order_draft:1:5"]));
  });

  it("ждёт офиса или вышел на другую сумму — сказано сразу, пока агент у прилавка", async () => {
    apiMock.createOrder.mockResolvedValue({ id: 900, total: 120000, held: true, holdReason: "Скидка 15% выше порога 7%" });
    fromCart();
    await confirm();
    expect(toast()).toMatch(/^Лавка: .*15.*; называли 108 000.*, выходит 120 000/);
    expect(useToastStore.getState().toast?.variant).toBe("warning");
  });

  it("место на телефоне кончилось и связи нет — окно, а не «сохранён»; заказ на экране", async () => {
    const setItem = AsyncStorage.setItem;
    AsyncStorage.setItem = jest.fn(async () => { throw new Error("SQLITE_FULL"); });
    try {
      apiMock.createOrder.mockRejectedValue(new Error("Network Error"));
      fromCart();
      await confirm();
      expect(alert.mock.calls.at(-1)?.[0]).toBe("Заказ НЕ сохранён");
      expect(mockRouter.back).not.toHaveBeenCalled();
    } finally { AsyncStorage.setItem = setItem; }
  });

  it("открыли уведомление, не дождавшись ответа, — закрывается заказ, а не то, что поверх", async () => {
    let answer = (_v: object) => {};
    apiMock.createOrder.mockImplementation(() => new Promise(ok => { answer = ok; }));
    fromCart();
    await confirm();
    coverScreen();
    answer({ id: 900 });
    await settle();
    expect(mockRouter.back).not.toHaveBeenCalled();
    uncoverScreen();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });
});

describe("черновик", () => {
  it("у каждого магазина свой: чужой не предлагают, свой продолжают с тем же ключом, чужой остаётся", async () => {
    await leave(5, "Лавка");
    await leave(6, "Рынок");
    Object.assign(mockRouteParams, { shopId: "5", shopName: "Лавка" });
    showScreen(<NewOrderScreen />);
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(alert.mock.calls[0][1]).toBe("Найден неотправленный заказ для Лавка (1 товар)");
    choose("Продолжить");
    // Заказ мимо корзины: в ней ждёт набранное для другого магазина.
    useCartStore.setState({ carts: { 1: [LINE] } } as never);
    apiMock.createOrder.mockResolvedValue({ id: 900, total: 108000 });
    await confirm();
    expect(apiMock.createOrder.mock.calls[0][0]).toMatchObject({ idempotencyKey: "ключ-5" });
    expect(await drafts()).toEqual(["order_draft:1:6"]);
    expect(cart()).toHaveLength(1);
  });

  it("«Начать заново» стирает только его", async () => {
    await leave(5, "Лавка");
    await leave(6, "Рынок", { savedAt: Date.now() - 60_000 });
    showScreen(<NewOrderScreen />);
    // Магазин ещё не выбран — предлагают самый свежий.
    await waitFor(() => expect(alert.mock.calls[0]?.[1]).toMatch(/для Лавка/));
    choose("Начать заново");
    await waitFor(async () => expect(await drafts()).toEqual(["order_draft:1:6"]));
  });

  it("ушёл с экрана сразу после правки — последнее нажатие в черновике, и об этом сказано", async () => {
    const view = fromCart();
    fireEvent.click(await screen.findByTestId("line-plus-7"));
    view.unmount();
    await waitFor(async () => expect(await drafts()).toEqual(["order_draft:1:5"]));
    expect(JSON.parse((await AsyncStorage.getItem("order_draft:1:5")) ?? "").lines[0].quantity).toBe("13");
    expect(toast()).toMatch(/^Заказ не отправлен — сохранён черновиком/);
  });

  it("открыл и ничего не тронул — черновика нет: корзина на месте", async () => {
    const view = fromCart();
    await screen.findByTestId("line-7");
    view.unmount();
    await settle();
    expect(await drafts()).toEqual([]);
    expect(toast()).toBe("");
  });
});

describe("что мешает подтвердить", () => {
  it("товар привезли, пока черновик лежал, — остаток свежий, заказ уходит", async () => {
    apiMock.createOrder.mockResolvedValue({ id: 900, total: 108000 });
    fromCart([{ ...LINE, available: 0 }]);
    // Пока каталог не пришёл, остаток — вчерашний ноль.
    expect(screen.getByTestId("order-blocked").textContent).toBe("«Сахар 1 кг»: на складе 0, в заказе 12");
    await settle();
    expect(screen.queryByTestId("order-blocked")).toBeNull();
    await confirm();
    expect(apiMock.createOrder).toHaveBeenCalledTimes(1);
  });

  it("больше ста строк сервер не примет — сказано до отправки", async () => {
    fromCart(Array.from({ length: 101 }, (_, i) => ({ ...LINE, productId: 100 + i })));
    expect(screen.getByTestId("order-blocked").textContent).toBe("В одном заказе до 100 товаров — остальные оформите вторым");
    await confirm();
    expect(apiMock.createOrder).not.toHaveBeenCalled();
  });
});

describe("«назад» на телефоне", () => {
  const os = Platform.OS;
  afterEach(() => { Platform.OS = os; });

  it("на шаг назад, а не вон из заказа; на первом шаге — обычное «назад»", () => {
    Platform.OS = "android";
    const listeners: (() => boolean)[] = [];
    const add = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_e, fn) => {
      const heard = fn as () => boolean;
      listeners.push(heard);
      return { remove: () => { listeners.splice(listeners.indexOf(heard), 1); } };
    });
    const onBack = jest.fn();
    const { rerender } = renderHook(({ step }) => useHardwareBack(step > 1, onBack), { initialProps: { step: 2 } });
    expect(listeners).toHaveLength(1);
    expect(listeners[0]()).toBe(true);
    expect(onBack).toHaveBeenCalledTimes(1);
    // Поверх открыт другой экран: «назад» — уже его.
    coverScreen();
    expect(listeners).toHaveLength(0);
    uncoverScreen();
    rerender({ step: 1 });
    expect(listeners).toHaveLength(0);
    add.mockRestore();
  });
});
