/**
 * Заказ, сделанный в подвале, уходит, пока телефон в кармане.
 *
 * У свёрнутого приложения часы стоят, а закрытое не работает вовсе: заказы и
 * отметки ждали, пока агент снова его откроет, — бывало, до вечера. Точку же
 * система приносит и тогда. Дошла точка — связь есть, уходит и остальное.
 *
 * Нарочные поломки: не звать sendAll из задачи — падает «дошла точка»; не
 * узнать, кто вошёл, — оно же; звать всегда — «связи нет».
 */
const mockKeys: Record<string, string> = {};
jest.mock("../storage", () => ({
  SecureStore: { getItemAsync: jest.fn(async (k: string) => mockKeys[k] ?? null), setItemAsync: jest.fn(async () => {}), deleteItemAsync: jest.fn(async () => {}) },
}));
jest.mock("../api", () => ({ API_BASE: "https://test.local", createOrder: jest.fn(), updatePlanStatus: jest.fn(async () => {}), saveLocation: jest.fn(), saveLocations: jest.fn() }));
jest.mock("../lib/visit-ping", () => ({ sendVisitPing: jest.fn(async () => {}) }));

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as TaskManager from "expo-task-manager";
import * as api from "../api";
import "../backgroundLocation";
import { useAuthStore } from "../store/auth";
import { useOfflineStore } from "../store/offline";
import { useVisitQueue } from "../store/visit-queue";

const task = (TaskManager.defineTask as jest.Mock).mock.calls.find(([name]) => name === "background-location-task")![1] as (e: { data: unknown; error: null }) => Promise<void>;
const server = api as unknown as Record<string, jest.Mock>;
const point = () => task({ data: { locations: [{ coords: { latitude: 41.3, longitude: 69.2, accuracy: 10 }, timestamp: Date.now() }] }, error: null });
const onDisk = async (key: string) => JSON.parse((await AsyncStorage.getItem(key)) ?? "[]") as { id: string }[];

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  // Приложение закрыто: очереди никто не читал, кто вошёл — никто не спрашивал.
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: false });
  useVisitQueue.setState({ actions: [], loaded: false });
  useAuthStore.setState({ user: null, isLoading: true, isAuthenticated: false });
  Object.assign(mockKeys, { session_token: "k", cached_user: JSON.stringify({ id: 7, name: "Али", role: "agent" }) });
  const mine = { createdAt: new Date().toISOString(), synced: false, status: "pending", ownerId: 7 };
  await AsyncStorage.multiSet([
    ["gps_owner", "7"],
    ["pending_orders", JSON.stringify([{ ...mine, id: "o1", shopName: "Лавка", input: { shopId: 5, idempotencyKey: "o1", items: [] } }, { ...mine, id: "чужой", ownerId: 8, input: { shopId: 5, idempotencyKey: "чужой", items: [] } }])],
    ["pending_visit_actions", JSON.stringify([{ ...mine, id: "v1", planId: 3, status: "visited" }])],
  ]);
  server.createOrder.mockResolvedValue({ id: 900 });
  server.saveLocation.mockResolvedValue(undefined);
  server.saveLocations.mockResolvedValue(undefined);
});

it("дошла точка — следом свои заказы и отметки, хотя приложение закрыто", async () => {
  await point();
  expect(server.createOrder.mock.calls.map(c => c[0].idempotencyKey)).toEqual(["o1"]);
  expect(server.updatePlanStatus).toHaveBeenCalledTimes(1);
  expect((await onDisk("pending_orders")).map(o => o.id)).toEqual(["чужой"]);
  expect(await onDisk("pending_visit_actions")).toEqual([]);
});

it("связи нет — точка ждёт, и остальное не трогаем", async () => {
  server.saveLocation.mockRejectedValue(new Error("Network Error"));
  server.saveLocations.mockRejectedValue(new Error("Network Error"));
  await point();
  expect(server.createOrder).not.toHaveBeenCalled();
  expect(await onDisk("pending_orders")).toHaveLength(2);
});

it("вышли из аккаунта — ничего не уходит", async () => {
  delete mockKeys.session_token;
  await point();
  expect(server.createOrder).not.toHaveBeenCalled();
});
