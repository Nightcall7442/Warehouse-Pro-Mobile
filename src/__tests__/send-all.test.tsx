/**
 * Накопленное уходит само (lib/send-all, components/AutoSync).
 *
 * Поводом была только вернувшаяся связь. Минутный сбой сервера, при живой связи,
 * держал заказ до тех пор, пока агент не свернёт приложение.
 */
const mockNet: { tell?: (s: { isConnected: boolean | null }) => void } = {};
jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: { addEventListener: (fn: (s: { isConnected: boolean | null }) => void) => { mockNet.tell = fn; return () => { mockNet.tell = undefined; }; } },
}));
jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  createOrder: jest.fn(), markDelivered: jest.fn(), updatePlanStatus: jest.fn(), createShop: jest.fn(),
}));
jest.mock("../backgroundLocation", () => ({ keepTracking: jest.fn(async () => {}), stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../lib/track-points", () => ({ flushPendingLocations: jest.fn(async () => {}) }));
jest.mock("../lib/lost-shot", () => ({ recoverShot: jest.fn(async () => null) }));
jest.mock("../lib/open-place", () => ({ openPlace: jest.fn() }));
// Настоящий, но считаем, сколько раз позвали.
jest.mock("../lib/send-all", () => {
  const real = jest.requireActual("../lib/send-all");
  return { sendAll: jest.fn(real.sendAll) };
});

import React from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as api from "../api";
import { AutoSync } from "../components/AutoSync";
import { recoverShot } from "../lib/lost-shot";
import { openPlace } from "../lib/open-place";
import { sendAll } from "../lib/send-all";
import { myCartLines, useCartStore } from "../store/cart";
import { useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";
import { useVisitQueue } from "../store/visit-queue";
import { useAuthStore } from "../store/auth";
import { keepTracking } from "../backgroundLocation";
import { flushPendingLocations } from "../lib/track-points";

const apiMock = api as unknown as Record<string, jest.Mock>;
const all = sendAll as jest.Mock;
const AT = "2026-12-24T08:00:00.000Z";
const USER = { id: 1, name: "Агент", role: "agent" };

const signIn = () => useAuthStore.setState({ user: USER as never, isAuthenticated: true, isLoading: false } as never);
const order = (id: string, shopId = 5) => ({ id, shopName: "Лавка", createdAt: AT, synced: false, ownerId: 1, input: { shopId, idempotencyKey: id, items: [{ productId: 7, quantity: 1, unitPrice: 9000 }] } });
const tick = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

let toActive: ((s: string) => void)[] = [];
let app: jest.SpyInstance;

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  await AsyncStorage.clear();
  toActive = [];
  app = jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, fn: (s: string) => void) => {
    toActive.push(fn);
    return { remove: () => { toActive = toActive.filter(f => f !== fn); } };
  }) as never);
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  useVisitQueue.setState({ actions: [], loaded: true, syncing: false });
  useShopQueue.setState({ shops: [], loaded: true, syncing: false });
  useAuthStore.setState({ user: null, isAuthenticated: false } as never);
});
afterEach(() => { app.mockRestore(); jest.useRealTimers(); });

describe("sendAll", () => {
  it("уходит всё; заказ на новую точку — следом за ней, с её настоящим номером", async () => {
    signIn();
    const log: string[] = [];
    const LOCAL = -1_790_000_000_000;
    apiMock.createShop.mockImplementation(async () => { log.push("магазин"); return { id: 44 }; });
    apiMock.createOrder.mockImplementation(async (o: { shopId: number }) => { log.push(`заказ на ${o.shopId}`); return { id: 1 }; });
    apiMock.updatePlanStatus.mockImplementation(async () => { log.push("визит"); });
    apiMock.markDelivered.mockImplementation(async () => { log.push("доставка"); });
    useShopQueue.setState({ shops: [{ localId: LOCAL, input: { name: "Точка", idempotencyKey: "s" }, createdAt: AT, ownerId: 1, synced: false, status_: "pending" }] });
    await useOfflineStore.getState().addOrder(order("o1", LOCAL));
    await useOfflineStore.getState().addDeliveryAction({ id: "d1", action: { type: "markDelivered", orderId: 9 }, createdAt: AT, synced: false, ownerId: 1 });
    await useVisitQueue.getState().add({ planId: 5, status: "visited" });
    await sendAll();
    expect([...log].sort()).toEqual(["визит", "доставка", "заказ на 44", "магазин"]);
    expect(log.indexOf("магазин")).toBeLessThan(log.indexOf("заказ на 44"));
    expect(flushPendingLocations).toHaveBeenCalledTimes(1);
  });

  it("никто не вошёл — ничего не трогаем: ушло бы под первым попавшимся", async () => {
    await sendAll({ now: true });
    expect(flushPendingLocations).not.toHaveBeenCalled();
  });

  it("повод посреди прохода не теряется: после него — ещё один", async () => {
    signIn();
    let end = () => {};
    (flushPendingLocations as jest.Mock).mockImplementationOnce(() => new Promise<void>(ok => { end = ok; }));
    const first = sendAll();
    const second = sendAll();
    await tick(1);
    expect(flushPendingLocations).toHaveBeenCalledTimes(1);
    end();
    await Promise.all([first, second]);
    expect(flushPendingLocations).toHaveBeenCalledTimes(2);
  });
});

it("вошёл — корзина, набранная до закрытия приложения, снова на месте", async () => {
  useCartStore.setState({ carts: {} });
  await AsyncStorage.setItem("cart:1", JSON.stringify({ lines: [{ productId: 7, name: "Сахар", unitPrice: 9000, quantity: "2", discount: "0", available: 5 }], savedAt: Date.now() }));
  signIn();
  const { unmount } = render(<QueryClientProvider client={new QueryClient()}><AutoSync /></QueryClientProvider>);
  await tick(0);
  expect(myCartLines().map(l => [l.productId, l.quantity])).toEqual([[7, "2"]]);
  unmount();
  useCartStore.setState({ carts: {} });
});

describe("AutoSync — когда отправлять", () => {
  const mount = async () => {
    const client = new QueryClient();
    const stale = jest.spyOn(client, "invalidateQueries");
    const view = render(<QueryClientProvider client={client}><AutoSync /></QueryClientProvider>);
    await tick(1);
    return { stale, view };
  };
  const down = () => apiMock.createOrder.mockRejectedValue(new Error("Network Error"));

  it("после входа — сразу; до входа — ни запроса", async () => {
    apiMock.createOrder.mockResolvedValue({ id: 1 });
    await AsyncStorage.setItem("pending_orders", JSON.stringify([order("o1")]));
    useOfflineStore.setState({ loaded: false });
    await useOfflineStore.getState().load();
    await mount();
    expect(apiMock.createOrder).not.toHaveBeenCalled();
    act(signIn);
    await tick(1);
    expect(apiMock.createOrder).toHaveBeenCalledTimes(1);
    expect(keepTracking).toHaveBeenCalledWith(1);
  });

  it("приложение закрыли из-под камеры: фото магазина открывает его анкету, фото визита — уходит с визитом", async () => {
    signIn();
    await mount();
    expect(recoverShot).toHaveBeenCalledWith(1);
    // Камера ни при чём: обычный запуск никуда не уводит.
    expect(openPlace).not.toHaveBeenCalled();
    all.mockClear();

    (recoverShot as jest.Mock).mockResolvedValueOnce("shop");
    await mount();
    expect(openPlace).toHaveBeenCalledWith("/shop/new?resume=1");
    const usual = all.mock.calls.length;

    (recoverShot as jest.Mock).mockResolvedValueOnce("visit");
    all.mockClear();
    await mount();
    expect(openPlace).toHaveBeenCalledTimes(1);
    expect(all).toHaveBeenCalledTimes(usual + 1);
  });

  it("связь вернулась, приложение открыли — отправляем; «связь есть» повторно — нет", async () => {
    signIn();
    await mount();
    all.mockClear();
    act(() => mockNet.tell?.({ isConnected: true }));
    expect(all).toHaveBeenCalledTimes(0);
    act(() => { mockNet.tell?.({ isConnected: false }); mockNet.tell?.({ isConnected: true }); });
    expect(all).toHaveBeenCalledTimes(1);
    act(() => toActive.forEach(fn => fn("background")));
    expect(all).toHaveBeenCalledTimes(1);
    act(() => toActive.forEach(fn => fn("active")));
    expect(all).toHaveBeenCalledTimes(2);
  });

  it("связь живая, а сервер лёг: пробуем по времени, пока не уйдёт, — и на этом всё", async () => {
    signIn();
    down();
    await useOfflineStore.getState().addOrder(order("o1"));
    await mount();
    expect(apiMock.createOrder).toHaveBeenCalledTimes(1);
    await tick(29_000);
    expect(apiMock.createOrder).toHaveBeenCalledTimes(1);
    await tick(2_000);
    expect(apiMock.createOrder).toHaveBeenCalledTimes(2);
    apiMock.createOrder.mockResolvedValue({ id: 1 });
    await tick(60_000);
    expect(apiMock.createOrder).toHaveBeenCalledTimes(3);
    all.mockClear();
    await tick(3_600_000);
    expect(all).not.toHaveBeenCalled();
  });

  it("ушло — перечитывается то, что от этого устарело, и только оно", async () => {
    signIn();
    apiMock.updatePlanStatus.mockResolvedValue(undefined);
    apiMock.createOrder.mockResolvedValue({ id: 1 });
    const { stale } = await mount();
    const keys = () => stale.mock.calls.map(c => (c[0] as { queryKey: string[] }).queryKey[0]);
    expect(keys()).toEqual([]);
    await act(async () => { await useVisitQueue.getState().submit({ planId: 5, status: "visited" }); });
    expect(keys()).toEqual(expect.arrayContaining(["plans", "myQuota", "agentKpi"]));
    expect(keys()).not.toContain("myOrders");
    stale.mockClear();
    await act(async () => { await useOfflineStore.getState().submitOrder(order("o2")); });
    expect(keys()).toEqual(expect.arrayContaining(["myOrders", "plans", "myDebts"]));
  });
});
