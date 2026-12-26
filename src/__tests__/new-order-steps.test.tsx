/**
 * Новый заказ в три шага: магазин → товары → проверка.
 *
 * Было одной страницей на тысячу строк: товары выбирали в окне поверх шага,
 * количество и скидку набирали в полях каждой строки, а «назад» из окна теряла
 * место в списке. Здесь — как шаги ходят и что на каждом видно; отправка,
 * черновики и цены — в соседних проверках (order-screen-queue, like-last-time,
 * order-preview-tiers, repeat-order-card).
 */
const mockRouteParams: Record<string, string> = {};
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
const mockCam: { props: { onBarcodeScanned?: (e: { data: string }) => void; enableTorch?: boolean; onMountError?: () => void } | null } = { props: null };
const mockCamera = { granted: true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockRouteParams,
  useFocusEffect: (cb: () => void | (() => void)) => { const { useEffect } = require("react"); useEffect(() => cb(), [cb]); },
}));
jest.mock("expo-camera", () => ({
  CameraView: (props: never) => { mockCam.props = props; const { useEffect } = require("react"); useEffect(() => () => { mockCam.props = null; }, []); return null; },
  Camera: { getCameraPermissionsAsync: jest.fn(async () => ({ granted: mockCamera.granted, canAskAgain: true })), requestCameraPermissionsAsync: jest.fn(async () => ({ granted: mockCamera.granted, canAskAgain: true })) },
  useCameraPermissions: () => [{ granted: true }, jest.fn()],
}));
const mockSetOptions = jest.fn();
jest.mock("expo-router/react-navigation", () => ({ useNavigation: () => ({ setOptions: mockSetOptions, dispatch: jest.fn() }), usePreventRemove: jest.fn() }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../components/SecureImage", () => ({ SecureImage: () => null }));
jest.mock("../lib/pick-photo", () => ({ allowCamera: jest.fn(async () => mockCamera.granted) }));
jest.mock("../store/recentShops", () => ({ getRecentShopIds: jest.fn(async () => [6]), addRecentShop: jest.fn(async () => {}) }));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  createOrder: jest.fn(), getProducts: jest.fn(), getAvailableShops: jest.fn(), getRepeatDraft: jest.fn(async () => null),
}));

import React from "react";
import { BackHandler, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import * as realApi from "../api";
import NewOrder from "../../app/order/new";
import { saveOfflineCopy } from "../lib/offline-copy";
import { useCartStore } from "../store/cart";
import { useOfflineStore } from "../store/offline";
import { addRecentShop } from "../store/recentShops";
import { useToastStore } from "../store/toast";
import { flat, settle, showScreen, signIn, typeAmount } from "../__mocks__/screen-doubles";
import { keyboardAway, tapField, typingIn, watchKeyboard } from "../__mocks__/typing-double";

const api = realApi as unknown as Record<"createOrder" | "getProducts" | "getAvailableShops" | "getRepeatDraft", jest.Mock>;
const VODA = { id: 1, name: "Вода 0,5", code: "V", barcode: "4780000000017", unitPrice: "3000.00", basePrice: "3000.00", unit: "pcs", available: "3.000", packSize: null };
const SOK = { id: 2, name: "Сок", code: "S", barcode: "4780000000024", unitPrice: "12000.00", basePrice: "12000.00", unit: "pcs", available: "40.000" };
const CHAY = { id: 3, name: "Чай", code: "C", barcode: "4780000000031", unitPrice: "9000.00", basePrice: "9000.00", unit: "pcs", available: "0.000" };
const LAVKA = { id: 5, name: "Лавка", address: "ул. Навои, 12", city: "Хива", debt: "850000.00", status: "active" };
const RYNOK = { id: 6, name: "Рынок", city: "Хива", debt: "0", status: "active" };
const line = (id: number, name: string, unitPrice: number, quantity: string) => ({ productId: id, name, unitPrice, quantity, discount: "0", available: null });

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  for (const k of Object.keys(mockRouteParams)) delete mockRouteParams[k];
  mockCamera.granted = true;
  signIn("agent");
  useCartStore.setState({ carts: {} });
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  api.getProducts.mockReset().mockResolvedValue([VODA, SOK, CHAY]);
  api.getAvailableShops.mockReset().mockResolvedValue([LAVKA, RYNOK]);
  api.getRepeatDraft.mockReset().mockResolvedValue(null);
  api.createOrder.mockReset().mockResolvedValue({ id: 900, total: 36000 });
});

const open = async (params: Record<string, string> = {}) => { Object.assign(mockRouteParams, params); const shown = showScreen(<NewOrder />); await settle(); return shown; };
const forShop = () => open({ shopId: "5", shopName: "Лавка" });
/** Шаг, который сейчас наверху, — остальные под ним не нажимаются. */
const top = () => ["shop", "goods", "check"].find(s => { const layer = screen.queryByTestId(`order-${s}`); return layer && layer.firstElementChild?.getAttribute("aria-hidden") !== "true"; });
const step = (name: string) => within(screen.getByTestId(`order-${name}`));
const back = () => fireEvent.click(step(top()!).getByLabelText("Назад"));

describe("шаги", () => {
  it("магазин → товары → проверка → заказ; магазин запомнен среди недавних", async () => {
    await open();
    expect(top()).toBe("shop");
    fireEvent.click(screen.getByTestId("order-shop-5"));
    expect(top()).toBe("goods");
    expect(addRecentShop).toHaveBeenCalledWith(5);
    // У товаров — чей заказ и сколько магазин уже должен.
    expect(flat(screen.getByTestId("order-goods"))).toContain("ЛавкаДолг850000сум");
    await settle();
    fireEvent.click(screen.getByTestId("add-2"));
    fireEvent.click(screen.getByTestId("stepper-plus-2"));
    expect(flat(screen.getByTestId("picker-summary"))).toContain("1товар24000сум");
    fireEvent.click(screen.getByTestId("picker-done"));
    expect(top()).toBe("check");
    fireEvent.click(screen.getByText("Подтвердить заказ"));
    await settle();
    expect(api.createOrder.mock.calls[0][0]).toMatchObject({ shopId: 5, paymentMethod: "cash", discount: 0, items: [{ productId: 2, quantity: 2, unitPrice: 12000, discount: 0 }] });
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("«назад» — на шаг назад с тем же списком и набранным; с первого шага — вон из заказа", async () => {
    await open();
    fireEvent.click(screen.getByTestId("order-shop-5"));
    await settle();
    fireEvent.change(screen.getByPlaceholderText("Название, код или штрих-код"), { target: { value: "сок" } });
    await waitFor(() => expect(screen.queryByTestId("picker-thumb-1")).toBeNull());
    fireEvent.click(screen.getByTestId("add-2"));
    fireEvent.click(screen.getByTestId("picker-done"));
    back();
    expect(top()).toBe("goods");
    // Не заново открытая страница: поиск и отбор стоят, как их оставили.
    expect(screen.getByPlaceholderText<HTMLInputElement>("Название, код или штрих-код").value).toBe("сок");
    expect(screen.queryByTestId("picker-thumb-1")).toBeNull();
    expect(screen.getByTestId("stepper-2").textContent).toBe("1");
    back();
    expect(top()).toBe("shop");
    expect(mockRouter.back).not.toHaveBeenCalled();
    back();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("«назад» телефона — как стрелка: сперва закрывает камеру, потом шаг, и лишь на первом — заказ", async () => {
    const os = Platform.OS;
    const listeners: (() => boolean)[] = [];
    const heard = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_e, fn) => {
      listeners.push(fn as () => boolean);
      return { remove: () => { listeners.splice(listeners.indexOf(fn as () => boolean), 1); } };
    });
    /** Android спрашивает последнего, кто попросил. Никого — закрывает экран сам. */
    const press = () => { const last = listeners.at(-1); act(() => { last?.(); }); return last !== undefined; };
    Platform.OS = "android";
    try {
      await open();
      fireEvent.click(screen.getByTestId("order-shop-5"));
      fireEvent.click(screen.getByTestId("picker-scan"));
      await settle();
      expect(mockCam.props).not.toBeNull();
      expect(press()).toBe(true);
      expect(mockCam.props).toBeNull();
      expect(top()).toBe("goods");
      // На iPhone смахивание от края закрыло бы весь заказ — на внутреннем шаге его нет.
      expect(mockSetOptions).toHaveBeenLastCalledWith({ gestureEnabled: false });
      expect(press()).toBe(true);
      expect(top()).toBe("shop");
      expect(mockSetOptions).toHaveBeenLastCalledWith({ gestureEnabled: true });
      expect(press()).toBe(false);
    } finally { Platform.OS = os; heard.mockRestore(); }
  });

  it("пройденный шаг не читается вслух и не нажимается", async () => {
    await open();
    fireEvent.click(screen.getByTestId("order-shop-5"));
    const inner = screen.getByTestId("order-shop").firstElementChild as HTMLElement;
    expect(inner.getAttribute("aria-hidden")).toBe("true");
    expect(getComputedStyle(inner).pointerEvents).toBe("none");
    expect(screen.getByTestId("order-goods").firstElementChild?.getAttribute("aria-hidden")).not.toBe("true");
  });

  it("известный шаг не спрашивается: с карточки магазина — товары, из корзины — магазин и сразу проверка", async () => {
    const shown = await forShop();
    expect(["shop", "goods", "check"].map(s => screen.queryByTestId(`order-${s}`) !== null)).toEqual([false, true, false]);
    shown.unmount();

    delete mockRouteParams.shopId; delete mockRouteParams.shopName;
    useCartStore.setState({ carts: { 1: [line(2, "Сок", 12000, "3")] } });
    await open({ fromCart: "1" });
    expect(top()).toBe("shop");
    fireEvent.click(screen.getByTestId("order-shop-6"));
    expect(top()).toBe("check");
    expect(screen.queryByTestId("order-goods")).toBeNull();
    // Товар всё равно можно добавить: шаг товаров откроется поверх.
    await settle();
    fireEvent.click(screen.getByText("Добавить"));
    expect(top()).toBe("goods");
    expect(screen.getByTestId("stepper-2").textContent).toBe("3");
  });

  it("недавние магазины — первыми, выбранный отмечен, новый заводится отсюда же", async () => {
    await open();
    const rows = () => [...document.querySelectorAll("[data-testid^='order-shop-']")].map(e => e.getAttribute("data-testid")).filter(id => /\d$/.test(id ?? ""));
    expect(rows()).toEqual(["order-shop-6", "order-shop-5"]);
    expect(flat(screen.getByTestId("shop-picker-list"))).toMatch(/^Недавние1РЫРынок/);
    fireEvent.click(screen.getByLabelText("Новый магазин"));
    expect(mockRouter.push).toHaveBeenCalledWith("/shop/new?order=1");
  });
});

describe("товары", () => {
  it("остаток рядом с ценой; «+» — до остатка, чего нет на складе — не взять", async () => {
    await forShop();
    expect(flat(screen.getByTestId("picker-stock-1"))).toBe("3шт");
    fireEvent.click(screen.getByTestId("add-1"));
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByTestId("stepper-plus-1"));
    expect(screen.getByTestId("stepper-1").textContent).toBe("3");
    expect(screen.queryByTestId("add-3")).toBeNull();
    fireEvent.click(screen.getByTestId("stepper-minus-1"));
    expect(screen.getByTestId("stepper-1").textContent).toBe("2");
  });

  it("сорок ящиков набирают числом, ноль убирает из заказа", async () => {
    await forShop();
    fireEvent.click(screen.getByTestId("add-2"));
    await typeAmount(2, "24", "list");
    expect(screen.getByTestId("stepper-2").textContent).toBe("24");
    await typeAmount(2, "0", "list");
    expect(screen.getByTestId("add-2")).toBeTruthy();
    expect(screen.queryByTestId("picker-summary")).toBeNull();
  });

  it("камера: каждый код — плюс один; незнакомый и сверх остатка — сказано, не прибавлено", async () => {
    let now = Date.now();
    const clock = jest.spyOn(Date, "now").mockImplementation(() => now);
    const scan = (data: string) => { now += 5_000; act(() => { mockCam.props?.onBarcodeScanned?.({ data }); }); return flat(screen.getByTestId("picker-scanned")); };
    try {
      await forShop();
      fireEvent.click(screen.getByTestId("picker-scan"));
      await settle();
      expect(scan(SOK.barcode)).toBe("Взаказе1·Сок");
      expect(scan(SOK.barcode)).toBe("Взаказе2·Сок");
      expect(scan("999")).toBe("Код999ненайден");
      for (let i = 0; i < 3; i++) scan(VODA.barcode);
      expect(scan(VODA.barcode)).toBe("Большенаскладенет·Вода0,5");
      expect(screen.getByTestId("stepper-1").textContent).toBe("3");
      fireEvent.click(screen.getByTestId("picker-scan-torch"));
      expect(mockCam.props?.enableTorch).toBe(true);
      // Ушёл проверять — камера выключилась, вернулся — список, а не она.
      fireEvent.click(screen.getByTestId("picker-done"));
      expect(mockCam.props).toBeNull();
      back();
      expect(mockCam.props).toBeNull();
    } finally { clock.mockRestore(); }
  });

  it("камеру не разрешили — полосы нет, список на месте", async () => {
    mockCamera.granted = false;
    await forShop();
    fireEvent.click(screen.getByTestId("picker-scan"));
    await settle();
    expect(mockCam.props).toBeNull();
    expect(screen.getByTestId("picker-search")).toBeTruthy();
  });
});

describe("проверка", () => {
  const check = async (lines: object[]) => {
    useCartStore.setState({ carts: { 1: lines } } as never);
    return open({ fromCart: "1", shopId: "5", shopName: "Лавка" });
  };

  it("скидка строки — в окне; сумма, её доля и итог сходятся с тем, что уходит", async () => {
    await check([line(2, "Сок", 12000, "10"), line(1, "Вода 0,5", 3000, "2")]);
    fireEvent.click(screen.getByTestId("line-discount-2"));
    fireEvent.change(await screen.findByTestId("amount-discount"), { target: { value: "5" } });
    fireEvent.click(screen.getByTestId("amount-save"));
    await settle();
    expect(screen.getByTestId("line-discount-2").textContent).toBe("−5 %");
    expect(flat(screen.getByTestId("line-total-2"))).toBe("114000сум");
    expect(flat(screen.getByTestId("order-check"))).toContain("Безскидки126000сумСкидка4,8%−6000сумКоплате120000сум");
    expect(flat(screen.getByTestId("order-total"))).toBe("120000сум");
    fireEvent.click(screen.getByTestId("pay-debt"));
    fireEvent.click(screen.getByText("Подтвердить заказ"));
    await settle();
    const sent = api.createOrder.mock.calls[0][0];
    expect(sent.paymentMethod).toBe("debt");
    // Одна скидка на заказ — такая, чтобы сервер вышел на ту же сумму.
    expect(126000 * (1 - sent.discount / 100)).toBeCloseTo(120000, 2);
  });

  it("набрано больше, чем есть, — сказано, чего и сколько; кнопка не отправляет", async () => {
    await check([line(1, "Вода 0,5", 3000, "7")]);
    expect(screen.getByTestId("line-stock-1").textContent).toBe("На складе только 3 шт");
    expect(screen.getByTestId("order-blocked").textContent).toBe("«Вода 0,5»: на складе 3, в заказе 7");
    fireEvent.click(screen.getByText("Подтвердить заказ"));
    await settle();
    expect(api.createOrder).not.toHaveBeenCalled();
    await typeAmount(1, "3");
    expect(screen.queryByTestId("order-blocked")).toBeNull();
    expect(screen.queryByTestId("take-what-is")).toBeNull();
  });

  // Нарочная поломка: убрать кнопку — агенту оптового магазина снова править каждую строку.
  it("не хватает в нескольких строках — сказано, в скольких, и правится одним нажатием", async () => {
    await check([line(1, "Вода 0,5", 3000, "7"), line(2, "Сок", 12000, "2"), line(3, "Чай", 9000, "50")]);
    expect(screen.getByTestId("order-blocked").textContent).toBe("Не хватает на складе: 2 товара");
    fireEvent.click(screen.getByTestId("take-what-is"));
    await settle();
    expect(screen.getByTestId("line-1").textContent).toBe("3");
    expect(screen.getByTestId("line-2").textContent).toBe("2");
    // Чая нет совсем — строки нет, и об этом сказано.
    expect(screen.queryByTestId("line-3")).toBeNull();
    expect(useToastStore.getState().toast?.message).toBe("Нет на складе, убрано: Чай");
    expect(screen.queryByTestId("order-blocked")).toBeNull();
    // Само нажатие ничего не отправляет: сначала видно, что получилось.
    expect(api.createOrder).not.toHaveBeenCalled();
  });

  it("«−» не уводит ниже единицы, убирает крестик; пусто — сказано и есть куда идти", async () => {
    await check([line(2, "Сок", 12000, "2")]);
    fireEvent.click(screen.getByTestId("line-minus-2"));
    fireEvent.click(screen.getByTestId("line-minus-2"));
    expect(screen.getByTestId("line-2").textContent).toBe("1");
    fireEvent.click(screen.getByTestId("line-plus-2"));
    expect(screen.getByTestId("line-2").textContent).toBe("2");
    fireEvent.click(screen.getByTestId("line-drop-2"));
    expect(screen.getByTestId("order-blocked").textContent).toBe("Добавьте хотя бы один товар");
    fireEvent.click(screen.getByText("Выбрать товары"));
    expect(top()).toBe("goods");
  });

  it("примечание и обещанный срок уходят с заказом", async () => {
    await check([line(2, "Сок", 12000, "2")]);
    fireEvent.change(screen.getByTestId("order-notes"), { target: { value: "Звонить с утра" } });
    fireEvent.click(screen.getByLabelText("День доставки: Завтра"));
    fireEvent.click(screen.getByLabelText("Время доставки: 13:00"));
    fireEvent.click(screen.getByText("Подтвердить заказ"));
    await settle();
    const { notes, promisedDeliveryAt } = api.createOrder.mock.calls[0][0];
    const at = new Date(promisedDeliveryAt);
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    expect([notes, at.getHours(), at.getDate()]).toEqual(["Звонить с утра", 13, tomorrow.getDate()]);
  });
});

/*
  Подключение копии однажды потеряли при слиянии веток, и утром без связи агент
  видел «Ничего не найдено» вместо своих магазинов.
*/
describe("без связи", () => {
  const down = () => { api.getProducts.mockRejectedValue(new Error("Network Error")); api.getAvailableShops.mockRejectedValue(new Error("Network Error")); };

  it("магазины и каталог — из отложенной копии, и об этом сказано", async () => {
    await saveOfflineCopy("shops", 1, [LAVKA, RYNOK]);
    // Каталог — копия ЭТОГО магазина: у каждого свои цены и ступени.
    await saveOfflineCopy("products", 1, [{ ...SOK, unitPrice: "11000.00" }], "shop5");
    down();
    await open();
    expect(step("shop").getByTestId("stale-note")).toBeTruthy();
    fireEvent.click(screen.getByTestId("order-shop-5"));
    await settle();
    expect(step("goods").getByTestId("stale-note")).toBeTruthy();
    expect(screen.queryByTestId("card-prices")).toBeNull();
    fireEvent.click(screen.getByTestId("add-2"));
    expect(flat(screen.getByTestId("picker-summary"))).toContain("11000сум");
  });

  it("цен этого магазина на телефоне нет — показаны обычные, и это сказано", async () => {
    await saveOfflineCopy("products", 1, [SOK], "shop0");
    down();
    await forShop();
    expect(screen.getByTestId("card-prices").textContent).toMatch(/^Цен этого магазина на телефоне нет/);
    expect(screen.getByTestId("picker-thumb-2")).toBeTruthy();
  });

  it("сервер только думает — обычные цены вместо своих на секунду не мелькают", async () => {
    await saveOfflineCopy("products", 1, [SOK], "shop0");
    let answer = (_v: object[]) => {};
    api.getProducts.mockImplementation(() => new Promise(ok => { answer = ok; }));
    await forShop();
    expect(screen.queryByTestId("picker-thumb-2")).toBeNull();
    answer([{ ...SOK, unitPrice: "11000.00" }]);
    await settle();
    expect(flat(screen.getByTestId("order-goods"))).toContain("11000сум");
    expect(screen.queryByTestId("card-prices")).toBeNull();
  });

  it("копии нет — причина и «Повторить», а не «ничего не найдено»", async () => {
    down();
    await open();
    expect(screen.getByText("Не удалось загрузить магазины")).toBeTruthy();
    api.getAvailableShops.mockResolvedValue([LAVKA]);
    fireEvent.click(screen.getByText("Повторить"));
    await settle();
    expect(screen.getByTestId("order-shop-5")).toBeTruthy();
  });

  it("сервер только думает — первые секунды о старой копии молчим", async () => {
    await saveOfflineCopy("shops", 1, [LAVKA]);
    api.getAvailableShops.mockImplementation(() => new Promise(() => {}));
    await open();
    expect(screen.getByTestId("order-shop-5")).toBeTruthy();
    expect(screen.queryByTestId("stale-note")).toBeNull();
    await settle(2_700);
    expect(screen.getByTestId("stale-note")).toBeTruthy();
  });
});

describe("клавиатура", () => {
  const hung = watchKeyboard();
  const find = async (id: string, words: string) => { const field = await screen.findByTestId(id); tapField(field); fireEvent.change(field, { target: { value: words } }); return field; };

  it("искали по названию и магазин, и товар — на следующем шаге её уже нет", async () => {
    await open();
    await find("order-shop-search", "Лавка");
    fireEvent.click(await screen.findByTestId("order-shop-5"));
    expect(typingIn()).toBeNull();
    await keyboardAway();
    expect(top()).toBe("goods");
    const goods = await find("picker-search", "сок");
    await waitFor(() => expect(screen.queryByTestId("picker-thumb-1")).toBeNull());
    // «+» набирать не мешает: следом ищут второй товар.
    fireEvent.click(screen.getByTestId("add-2"));
    expect(typingIn()).toBe(goods);
    fireEvent.click(screen.getByTestId("picker-done"));
    expect(typingIn()).toBeNull();
    await keyboardAway();
    expect(top()).toBe("check");
    expect(hung).toEqual([]);
  });

  it("стрелка с набранным поиском и камера на месте поиска", async () => {
    await open();
    fireEvent.click(await screen.findByTestId("order-shop-5"));
    await find("picker-search", "сок");
    fireEvent.click(screen.getByTestId("picker-scan"));
    await keyboardAway();
    expect(screen.queryByTestId("picker-search")).toBeNull();
    fireEvent.click(screen.getByTestId("picker-scan"));
    await find("picker-search", "чай");
    back();
    await keyboardAway();
    expect(top()).toBe("shop");
    expect(hung).toEqual([]);
  });
});
