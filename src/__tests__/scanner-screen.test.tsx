/**
 * Сканер.
 *
 * Было: первый найденный товар оставался на экране навсегда, следующий код не
 * читался до перезапуска приложения; каждый товар начинал отдельный заказ; без
 * связи не находилось ничего; отказ в камере — экран без выхода.
 */
const mockCam: { props: { onBarcodeScanned?: (e: { data: string }) => void; enableTorch?: boolean; onMountError?: () => void } | null } = { props: null };
const mockAccess = { now: { granted: true, canAskAgain: true, status: "granted" } as object | null, request: jest.fn(async () => ({})), read: jest.fn(async () => ({})) };
jest.mock("expo-camera", () => ({
  CameraView: (props: never) => { mockCam.props = props; const { useEffect } = require("react"); useEffect(() => () => { mockCam.props = null; }, []); return null; },
  useCameraPermissions: () => [mockAccess.now, mockAccess.request, mockAccess.read],
}));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../components/SecureImage", () => ({ SecureImage: () => null }));
jest.mock("../api", () => ({ API_BASE: "https://test.local", getProducts: jest.fn(), findByBarcode: jest.fn() }));

const mockRouter = { push: jest.fn(), back: jest.fn(), navigate: jest.fn() };
const mockFocus: { run: (() => void | (() => void)) | null; stop: (() => void) | void } = { run: null, stop: undefined };
jest.mock("expo-router", () => ({
  get router() { return mockRouter; },
  useRouter: () => mockRouter,
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    useEffect(() => { mockFocus.run = cb; mockFocus.stop = cb(); return () => { mockFocus.stop?.(); mockFocus.stop = undefined; }; }, [cb]);
  },
}));

import React from "react";
import { Alert, AppState, Linking } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen } from "@testing-library/react";
import * as realApi from "../api";
import { saveOfflineCopy } from "../lib/offline-copy";
import { useCartStore } from "../store/cart";
import Scanner from "../../app/(tabs)/barcode";
import { answer, flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const api = realApi as unknown as Record<"getProducts" | "findByBarcode", jest.Mock>;
const VODA = { id: 1, name: "Вода 0,5", code: "V", barcode: "4780000000017", unitPrice: "3000", basePrice: "3000", unit: "pcs", available: "40" };
const SOK = { id: 2, name: "Сок", code: "S", barcode: "4780000000024", unitPrice: "12000", basePrice: "12000", unit: "pcs", available: "2" };
const PUSTO = { id: 3, name: "Чай", code: "C", barcode: "4780000000031", unitPrice: "9000", basePrice: "9000", unit: "pcs", available: "0" };

let now = 0;
/** Поднести код: прошлый уже убрали. */
const scan = async (data: string) => { now += 5_000; act(() => { mockCam.props?.onBarcodeScanned?.({ data }); }); await settle(); };
const leave = () => act(() => { mockFocus.stop?.(); mockFocus.stop = undefined; });
const comeBack = () => act(() => { mockFocus.stop = mockFocus.run?.(); });

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  signIn("agent");
  useCartStore.setState({ carts: {} });
  mockAccess.now = { granted: true, canAskAgain: true, status: "granted" };
  api.getProducts.mockReset().mockResolvedValue([VODA, SOK, PUSTO]);
  api.findByBarcode.mockReset().mockResolvedValue(null);
  now = Date.now();
  jest.spyOn(Date, "now").mockImplementation(() => now);
});
afterEach(() => jest.restoreAllMocks());

const open = async () => { const shown = showScreen(<Scanner />); await settle(); return shown; };

describe("сканер", () => {
  it("товары один за другим: найден в телефоне, в заказ, следующий — и один заказ на всё", async () => {
    await open();
    await scan(VODA.barcode);
    expect(flat(screen.getByTestId("scan-found"))).toContain("Вода0,53000сум/штОстаток40шт");
    fireEvent.click(screen.getByTestId("scan-add"));
    fireEvent.click(screen.getByLabelText("Больше"));
    expect(flat(screen.getByTestId("scan-qty"))).toBe("2шт");

    await scan(SOK.barcode);
    expect(screen.getByTestId("scan-found").textContent).toContain("Сок");
    fireEvent.click(screen.getByTestId("scan-add"));
    // Больше остатка не набрать.
    fireEvent.click(screen.getByLabelText("Больше"));
    fireEvent.click(screen.getByLabelText("Больше"));
    expect(flat(screen.getByTestId("scan-qty"))).toBe("2шт");

    expect(flat(screen.getByTestId("cart-bar"))).toContain("Взаказе:2товара30000сум");
    fireEvent.click(screen.getByText("Оформить"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/order/new", params: { fromCart: "1" } });
    // Каталог лежит в телефоне: сервер не спрашивали ни разу.
    expect(api.findByBarcode).not.toHaveBeenCalled();
  });

  it("вернулся на вкладку — читает дальше; ушёл — камера выключена и фонарик тоже", async () => {
    await open();
    await scan(VODA.barcode);
    fireEvent.click(screen.getByLabelText("Фонарик"));
    expect(mockCam.props?.enableTorch).toBe(true);
    leave();
    expect(mockCam.props).toBeNull();
    comeBack();
    expect(mockCam.props?.enableTorch).toBe(false);
    await scan(SOK.barcode);
    expect(screen.getByTestId("scan-found").textContent).toContain("Сок");
  });

  it("нет на складе — сказано, и в заказ не предлагается", async () => {
    await open();
    await scan(PUSTO.barcode);
    expect(screen.getByTestId("scan-found").textContent).toContain("Нет на складе");
    expect(screen.queryByTestId("scan-add")).toBeNull();
  });

  it("незнакомый код спрашивается у сервера; нет и там — код на экране и поиск по названию", async () => {
    await open();
    await scan("4780000009999");
    expect(api.findByBarcode).toHaveBeenCalledWith("4780000009999");
    expect(flat(screen.getByTestId("scan-missing"))).toContain("ТакоготоваранетКод4780000009999");
    fireEvent.click(screen.getByText("Искать по названию"));
    expect(mockRouter.navigate).toHaveBeenCalledWith("/(tabs)/catalog");
    // Камера не остановилась.
    await scan(VODA.barcode);
    expect(screen.getByTestId("scan-found").textContent).toContain("Вода");
  });

  it("сервер товар знает, а телефон нет — показан, и список в телефоне перечитан", async () => {
    await open();
    api.findByBarcode.mockResolvedValue({ id: 7, name: "Новинка", code: "N", unitPrice: "5000", unit: "pcs", available: "6" });
    await scan("4780000000777");
    expect(screen.getByTestId("scan-found").textContent).toContain("Новинка");
    expect(api.getProducts).toHaveBeenCalledTimes(2);
  });

  it("без связи: свои товары находятся из копии, про незнакомый — честно, с повтором", async () => {
    await saveOfflineCopy("products", 1, [VODA, SOK], "shop0");
    api.getProducts.mockRejectedValue(new Error("Network Error"));
    api.findByBarcode.mockRejectedValue(new Error("Network Error"));
    await open();
    await scan(VODA.barcode);
    expect(screen.getByTestId("scan-found").textContent).toContain("Вода");
    await scan("4780000009999");
    expect(screen.getByTestId("scan-failed").textContent).toContain("Нет связи");
    expect(screen.queryByText("Такого товара нет")).toBeNull();
    api.findByBarcode.mockResolvedValue(null);
    fireEvent.click(screen.getByText("Повторить"));
    await settle();
    expect(screen.getByTestId("scan-missing")).toBeTruthy();
  });

  it("сервер думал о прежнем коде, а на экране уже следующий — прежний его не сменит", async () => {
    let late: (v: unknown) => void = () => {};
    api.findByBarcode.mockImplementationOnce(() => new Promise(r => { late = r; }));
    await open();
    await scan("4780000009999");
    expect(screen.getByTestId("scan-looking").textContent).toContain("4780000009999");
    await scan(VODA.barcode);
    await act(async () => { late(null); });
    expect(screen.getByTestId("scan-found").textContent).toContain("Вода");
  });

  it("крестик у заказа переспрашивает", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await open();
    await scan(VODA.barcode);
    fireEvent.click(screen.getByTestId("scan-add"));
    fireEvent.click(screen.getByLabelText("Очистить корзину"));
    expect(answer(alert, false)).toBe("Убрать всё из заказа?");
    expect(screen.getByTestId("cart-bar")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Очистить корзину"));
    answer(alert, true);
    expect(screen.queryByTestId("cart-bar")).toBeNull();
  });
});

describe("доступ к камере", () => {
  it("в первый раз телефон спрашивает сам, без лишней кнопки", async () => {
    mockAccess.now = { granted: false, canAskAgain: true, status: "undetermined" };
    await open();
    expect(mockAccess.request).toHaveBeenCalledTimes(1);
  });

  it("телефон больше не спрашивает — дорога в настройки, назад и к поиску; вернулся — перечитано", async () => {
    mockAccess.now = { granted: false, canAskAgain: false, status: "denied" };
    const settings = jest.fn(async () => {});
    Object.assign(Linking, { openSettings: settings });
    let change: (s: string) => void = () => {};
    jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, cb: (s: string) => void) => { change = cb; return { remove: () => {} }; }) as never);
    await open();
    expect(mockAccess.request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Открыть настройки"));
    expect(settings).toHaveBeenCalled();
    act(() => change("active"));
    expect(mockAccess.read).toHaveBeenCalled();
    fireEvent.click(screen.getByText("Искать по названию"));
    expect(mockRouter.navigate).toHaveBeenCalledWith("/(tabs)/catalog");
    fireEvent.click(screen.getByLabelText("Назад"));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("камера занята другой программой — сказано, и её можно включить снова", async () => {
    await open();
    act(() => { mockCam.props?.onMountError?.(); });
    fireEvent.click(screen.getByText("Повторить"));
    expect(mockCam.props).not.toBeNull();
  });
});
