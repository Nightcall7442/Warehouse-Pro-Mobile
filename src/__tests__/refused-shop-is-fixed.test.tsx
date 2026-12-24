/**
 * Новый магазин, который сервер не принял: анкету открывают и исправляют.
 *
 * Было: «Повторить» и «Убрать» — а убрать значило убрать и заказы на него.
 */
const mockRouteParams: Record<string, string> = {};
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
jest.mock("expo-router", () => ({
  get router() { return mockRouter; },
  useRouter: () => mockRouter, useLocalSearchParams: () => mockRouteParams, usePathname: () => "/", useFocusEffect: jest.fn(),
}));
jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  createOrder: jest.fn(), createShop: jest.fn(), uploadFile: jest.fn(), getTerritories: jest.fn(async () => []),
}));
jest.mock("../lib/prepare-photo", () => ({ preparePhoto: jest.fn(async (uri: string) => ({ dataUrl: `data:${uri}` })) }));
jest.mock("expo-file-system/legacy", () => ({ documentDirectory: "file:///doc/", copyAsync: jest.fn(async () => {}), deleteAsync: jest.fn(async () => {}) }));

import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import * as FileSystem from "expo-file-system/legacy";
import NewShopScreen from "../../app/shop/new";
import * as api from "../api";
import { PendingShops } from "../components/PendingShops";
import { useOfflineStore } from "../store/offline";
import { useShopQueue, type PendingShop } from "../store/shop-queue";
import { showScreen, signIn } from "../__mocks__/screen-doubles";

const apiMock = api as unknown as Record<string, jest.Mock>;
const KEY = "0b7a1c2e-3d4f-4a5b-8c6d-7e8f9a0b1c2d";
const LOCAL = -1_790_000_000_000;
const pending = (p: Partial<PendingShop> = {}): PendingShop => ({
  localId: LOCAL, input: { name: "Новая точка", city: "Хива", idempotencyKey: KEY },
  createdAt: new Date().toISOString(), ownerId: 1, synced: false, status_: "pending", ...p,
});

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  for (const k of Object.keys(mockRouteParams)) delete mockRouteParams[k];
  signIn("agent");
  useShopQueue.setState({ shops: [], loaded: true, syncing: false });
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
});

describe("магазин, который сервер не принял, исправляют", () => {
  const REFUSED = { status_: "failed" as const, retryable: false, failure: "refused" as const, error: "Территория не найдена" };
  const FULL = { name: "Новая точка", ownerName: "Рустам", phone: "+998901112233", city: "Хива", territoryId: 3, gpsLat: "41.55000000", gpsLng: "60.63000000", photoUrl: "https://s3/shops/9.jpg", idempotencyKey: KEY };
  const order = () => ({ id: "o1", shopName: "Новая точка", createdAt: new Date().toISOString(), synced: false, ownerId: 1, status: "pending" as const,
    input: { shopId: LOCAL, items: [{ productId: 7, quantity: 1, unitPrice: 12000, discount: 0 }], idempotencyKey: "1b7a1c2e-3d4f-4a5b-8c6d-7e8f9a0b1c2d" } });
  const open = () => { Object.assign(mockRouteParams, { fix: String(LOCAL) }); return showScreen(<NewShopScreen />); };

  it("«Исправить» — рядом с «Повторить» и «Убрать»; ведёт на анкету", () => {
    useShopQueue.setState({ shops: [pending(REFUSED)] });
    showScreen(<PendingShops page />);
    expect(screen.getByText("Повторить")).toBeTruthy();
    expect(screen.getByLabelText("Убрать")).toBeTruthy();
    fireEvent.click(screen.getByText("Исправить"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/shop/new", params: { fix: String(LOCAL) } });
  });

  it("анкета — со всем, что набрано, и с причиной; уходит тем же магазином, а за ним его заказ", async () => {
    useShopQueue.setState({ shops: [pending({ ...REFUSED, input: FULL })] });
    useOfflineStore.setState({ orders: [order()] });
    apiMock.createShop.mockResolvedValue({ id: 777 });
    apiMock.createOrder.mockResolvedValue({ id: 1, total: 12000 });
    open();
    expect(screen.getByText("Исправить магазин")).toBeTruthy();
    expect(screen.getByText("Территория не найдена")).toBeTruthy();
    expect(screen.getByText("Место записано")).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue("Новая точка"), { target: { value: "Новая точка 2" } });
    fireEvent.click(screen.getByText("Создать магазин"));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(apiMock.createShop.mock.calls[0][0]).toMatchObject({ ...FULL, name: "Новая точка 2" });
    expect(useShopQueue.getState().shops).toEqual([]);
    await act(async () => { await useOfflineStore.getState().syncAll({ now: true }); });
    expect(apiMock.createOrder).toHaveBeenCalledWith(expect.objectContaining({ shopId: 777 }));
  });

  it("отказали снова — новая причина на странице, магазин с правками в очереди, заказ на него цел", async () => {
    useShopQueue.setState({ shops: [pending(REFUSED)] });
    useOfflineStore.setState({ orders: [order()] });
    apiMock.createShop.mockRejectedValue(Object.assign(new Error("Такой телефон уже есть"), { serverRejected: true, forHumans: true }));
    open();
    fireEvent.change(screen.getByDisplayValue("Новая точка"), { target: { value: "Новая точка 2" } });
    fireEvent.click(screen.getByText("Создать магазин"));
    expect((await screen.findByTestId("fix-why")).textContent).toContain("Территория не найдена");
    await waitFor(() => expect(screen.getByTestId("fix-why").textContent).toContain("Такой телефон уже есть"));
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(useShopQueue.getState().shops).toMatchObject([{ localId: LOCAL, status_: "failed", retryable: false, error: "Такой телефон уже есть", input: { name: "Новая точка 2", idempotencyKey: KEY } }]);
    expect(useOfflineStore.getState().orders).toHaveLength(1);
  });

  it("чужой магазин на общем телефоне не открывается", () => {
    useShopQueue.setState({ shops: [pending({ ...REFUSED, ownerId: 2 })] });
    open();
    expect(screen.getByText("Новый магазин")).toBeTruthy();
    expect(screen.queryByDisplayValue("Новая точка")).toBeNull();
  });

  it("снимок и место остаются при нём: переснимать не нужно, а замена убирает прежний файл", async () => {
    useShopQueue.setState({ shops: [pending({ ...REFUSED, photoUri: "file:///doc/shop-1.jpg" })] });
    apiMock.createShop.mockRejectedValue(new Error("Network Error"));
    apiMock.uploadFile.mockRejectedValue(new Error("Network Error"));
    open();
    expect(document.querySelector('[style*="shop-1.jpg"], img[src*="shop-1.jpg"]')).toBeTruthy();
    fireEvent.click(screen.getByText("Создать магазин"));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(useShopQueue.getState().shops).toMatchObject([{ photoUri: "file:///doc/shop-1.jpg", failure: "offline" }]);
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
  });
});
