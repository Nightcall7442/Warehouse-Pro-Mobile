/**
 * Заказ и отметка курьера: сначала на телефон, потом на сервер (store/offline).
 */
jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  createOrder: jest.fn(), markOutForDelivery: jest.fn(), markDelivered: jest.fn(), markFailed: jest.fn(), completeDelivery: jest.fn(),
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as api from "../api";
import { useOfflineStore, type OfflineDeliveryAction, type OfflineOrder } from "../store/offline";
import { useAuthStore } from "../store/auth";
import { useToastStore } from "../store/toast";

const apiMock = api as unknown as Record<string, jest.Mock>;
const store = () => useOfflineStore.getState();
const onDisk = async (key: string) => JSON.parse((await AsyncStorage.getItem(key)) ?? "[]");
const wait = (ms: number) => new Promise(r => { setTimeout(r, ms); });
/** Приложение закрыли и открыли: код загружен заново, остался только диск. */
function restarted() {
  let out!: { fresh: { load: () => Promise<void>; syncAll: () => Promise<unknown>; getOrders: () => OfflineOrder[] }; freshApi: Record<string, jest.Mock> };
  jest.isolateModules(() => {
    // Диск — тот же самый.
    jest.doMock("@react-native-async-storage/async-storage", () => ({ __esModule: true, default: AsyncStorage }));
    const { useOfflineStore: again } = require("../store/offline") as typeof import("../store/offline");
    (require("../store/auth") as typeof import("../store/auth")).useAuthStore.setState({ user: { id: 1, name: "Агент", role: "agent" } as never });
    out = {
      fresh: { load: () => again.getState().load(), syncAll: () => again.getState().syncAll(), getOrders: () => again.getState().orders },
      freshApi: require("../api") as unknown as Record<string, jest.Mock>,
    };
  });
  return out;
}

const AT = "2026-12-24T14:30:00.000Z";
const order = (over: Partial<OfflineOrder> = {}): OfflineOrder => ({
  id: "o1", shopName: "Лавка", createdAt: AT, synced: false, ownerId: 1, quotedTotal: 108000,
  input: { shopId: 5, idempotencyKey: "key-1", items: [{ productId: 7, quantity: 12, unitPrice: 9000 }] }, ...over,
});
const mark = (id: string, action: OfflineDeliveryAction["action"]): OfflineDeliveryAction =>
  ({ id, action, createdAt: AT, synced: false, ownerId: 1, orderNumber: "ORD-9", shopName: "Лавка" });

beforeEach(async () => {
  await AsyncStorage.clear();
  Object.values(apiMock).forEach(fn => typeof fn === "function" && fn.mockReset());
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  useAuthStore.setState({ user: { id: 1, name: "Агент", role: "agent" } as never });
  useToastStore.setState({ toast: null });
});

describe("заказ", () => {
  it("на диске ещё до запроса; приложение закрыли на полпути — уйдёт с тем же ключом", async () => {
    let atRequest: unknown[] = [];
    let end = () => {};
    apiMock.createOrder.mockImplementationOnce(async () => { atRequest = await onDisk("pending_orders"); return new Promise((_ok, no) => { end = () => no(new Error("aborted")); }); });
    const saved = jest.fn();
    const first = store().submitOrder(order(), { patience: 5_000, onSaved: saved });
    await wait(20);
    expect(atRequest).toHaveLength(1);
    // Черновик стирают, только когда заказ уже лёг.
    expect(saved).toHaveBeenCalledTimes(1);

    const { fresh, freshApi } = restarted();
    await fresh.load();
    expect(fresh.getOrders()).toMatchObject([{ id: "o1", status: "pending", synced: false }]);
    freshApi.createOrder.mockResolvedValue({ id: 900 });
    expect(await fresh.syncAll()).toEqual({ synced: 1, failed: 0 });
    expect(freshApi.createOrder.mock.calls.at(-1)?.[0]).toMatchObject({ idempotencyKey: "key-1", recordedAt: AT });
    end();
    await first;
  });

  it("ответ потерялся, нажали ещё раз — в очереди тот же заказ, а не второй", async () => {
    apiMock.createOrder.mockRejectedValue(new Error("Network Error"));
    await store().submitOrder(order());
    await store().submitOrder(order({ id: "o2" }));
    expect(await onDisk("pending_orders")).toMatchObject([{ id: "o2", input: { idempotencyKey: "key-1" } }]);
    apiMock.createOrder.mockResolvedValue({ id: 900 });
    expect(await store().syncAll()).toEqual({ synced: 1, failed: 0 });
  });

  it("отказ сервера — заказа в очереди нет, набранное остаётся человеку", async () => {
    apiMock.createOrder.mockRejectedValue(Object.assign(new Error("Магазин закрыт"), { serverRejected: true, forHumans: true }));
    expect(await store().submitOrder(order())).toMatchObject({ result: "refused", why: "Магазин закрыт" });
    expect(await onDisk("pending_orders")).toEqual([]);
  });

  it("цена поменялась, пока ждали связи, — агенту сказаны обе суммы; ушло как обещано — тихо", async () => {
    await store().addOrder(order());
    apiMock.createOrder.mockResolvedValue({ id: 900, total: 120000 });
    await store().syncAll();
    expect(useToastStore.getState().toast).toMatchObject({ variant: "warning" });
    expect(useToastStore.getState().toast?.message.replace(/\s/g, " ")).toMatch(/Лавка: называли 108 000.*выходит 120 000/);

    useToastStore.setState({ toast: null });
    await store().addOrder(order({ id: "o3", input: { ...order().input, idempotencyKey: "key-3" } }));
    apiMock.createOrder.mockResolvedValue({ id: 901, total: 108000 });
    await store().syncAll();
    expect(useToastStore.getState().toast).toBeNull();
  });

  it("на магазин, который сам ещё не ушёл, — лежит и ждёт, запроса нет", async () => {
    const local = order({ input: { ...order().input, shopId: -7 } });
    expect(await store().submitOrder(local)).toMatchObject({ result: "waiting" });
    await store().syncAll({ now: true });
    expect(apiMock.createOrder).not.toHaveBeenCalled();
    await store().remapShopId(-7, 44);
    apiMock.createOrder.mockResolvedValue({ id: 902 });
    await store().syncAll();
    expect(apiMock.createOrder.mock.calls[0][0]).toMatchObject({ shopId: 44 });
  });
});

describe("отметка курьера", () => {
  it("«доставлен» заменяет не ушедшее «выехал» и помнит своё время", async () => {
    apiMock.markOutForDelivery.mockRejectedValue(new Error("Network Error"));
    apiMock.markDelivered.mockRejectedValueOnce(new Error("Network Error")).mockResolvedValue(undefined);
    await store().submitDelivery(mark("m1", { type: "markOutForDelivery", orderId: 9 }));
    await store().submitDelivery(mark("m2", { type: "markDelivered", orderId: 9, cashAmount: "150000" }));
    expect((await onDisk("pending_delivery_actions")).map((a: { id: string }) => a.id)).toEqual(["m2"]);
    await store().syncDeliveryActions();
    expect(apiMock.markDelivered).toHaveBeenLastCalledWith(9, "150000", AT);
    expect(await onDisk("pending_delivery_actions")).toEqual([]);
  });

  it("поздний отказ назван: какой заказ и почему", async () => {
    let answer = () => {};
    apiMock.markDelivered.mockImplementation(() => new Promise((_ok, no) => { answer = () => no(Object.assign(new Error("Заказ не назначен на вас"), { serverRejected: true, forHumans: true })); }));
    expect(await store().submitDelivery(mark("m1", { type: "markDelivered", orderId: 9 }), { patience: 10 })).toMatchObject({ result: "waiting", failure: "slow" });
    answer();
    await wait(5);
    expect(useToastStore.getState().toast?.message).toBe("Доставлено · ORD-9 · Лавка: отметка не принята. Заказ не назначен на вас");
    expect(store().deliveryActions[0]).toMatchObject({ retryable: false });
  });
});
