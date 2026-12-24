/**
 * Уведомления на телефон: завести, перечитать пришедшее, снять при выходе.
 *
 * Было: канал Android заводился последним, после удачной регистрации адреса, —
 * без ключей Google она не удаётся, и телефон молчал совсем, даже про своё
 * утреннее напоминание. Запустили без связи — адрес не уходил до следующего
 * запуска. А выход снимал адрес уже без ключа, и заказы вышедшего человека
 * продолжали светиться на экране блокировки.
 *
 * Здесь раньше проверялись сами заглушки: вызвали мок — убедились, что вызван.
 */
const mockOrder: string[] = [];
const mockArrive: { run: ((n: unknown) => void) | null } = { run: null };
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ status: "undetermined" })),
  requestPermissionsAsync: jest.fn(async () => { mockOrder.push("вопрос"); return { status: "granted" }; }),
  getExpoPushTokenAsync: jest.fn(async () => { mockOrder.push("адрес"); return { data: "ExponentPushToken[a]" }; }),
  setNotificationChannelAsync: jest.fn(async () => { mockOrder.push("канал"); }),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationReceivedListener: jest.fn((cb: (n: unknown) => void) => { mockArrive.run = cb; return { remove: jest.fn() }; }),
  getLastNotificationResponseAsync: jest.fn(async () => null),
  AndroidImportance: { HIGH: 4 },
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), canDismiss: () => false } }));
jest.mock("axios", () => {
  const post = jest.fn(async () => ({ data: { success: true } }));
  const client = { get: jest.fn(), post: jest.fn(async () => ({ data: { result: { data: { json: { success: true } } } } })), interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } } };
  return { __esModule: true, default: { create: () => client, post, isAxiosError: () => false }, post, client };
});

import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { AppState, Platform } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { logout } from "../api";
import { usePushNotifications } from "../hooks/usePushNotifications";
import { SecureStore } from "../storage";
import { useAuthStore } from "../store/auth";

const Notifications = require("expo-notifications");
const axios = require("axios");
const sent = () => axios.client.post.mock.calls.filter(([url]: [string]) => url.includes("registerPushToken"));

const realOS = Platform.OS;
let back: (state: string) => void = () => {};
let client: QueryClient;
const start = () => renderHook(() => usePushNotifications(), { wrapper: ({ children }) => React.createElement(QueryClientProvider, { client }, children) });
const quiet = () => act(async () => { await new Promise(r => setTimeout(r, 20)); });

beforeEach(async () => {
  jest.clearAllMocks();
  mockOrder.length = 0;
  client = new QueryClient();
  Object.assign(Platform, { OS: "android" });
  await SecureStore.deleteItemAsync("push_address");
  await SecureStore.setItemAsync("session_token", "ключ");
  jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, cb: (s: string) => void) => { back = cb; return { remove: () => {} }; }) as never);
  Notifications.getPermissionsAsync.mockResolvedValue({ status: "undetermined" });
  Notifications.requestPermissionsAsync.mockImplementation(async () => { mockOrder.push("вопрос"); Notifications.getPermissionsAsync.mockResolvedValue({ status: "granted" }); return { status: "granted" }; });
  Notifications.getExpoPushTokenAsync.mockImplementation(async () => { mockOrder.push("адрес"); return { data: "ExponentPushToken[a]" }; });
  useAuthStore.setState({ isAuthenticated: true, user: { id: 1, name: "Агент", role: "agent" } as never });
});
afterEach(() => { Object.assign(Platform, { OS: realOS }); jest.restoreAllMocks(); });

describe("адрес телефона", () => {
  it("Android: сначала канал, потом вопрос о разрешении, потом адрес", async () => {
    start();
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(mockOrder).toEqual(["канал", "вопрос", "адрес"]);
    expect(await SecureStore.getItemAsync("push_address")).toBe("ExponentPushToken[a]");
  });

  it("канал есть и тогда, когда адреса не дали: утреннему напоминанию сервер не нужен", async () => {
    Notifications.getExpoPushTokenAsync.mockRejectedValue(new Error("Default FirebaseApp is not initialized"));
    start();
    await quiet();
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith("default", expect.objectContaining({ importance: 4 }));
    expect(sent()).toHaveLength(0);
  });

  it("запустили без связи — вернулись в приложение, и адрес ушёл; второй раз не шлётся", async () => {
    axios.client.post.mockRejectedValueOnce(new Error("Network Error"));
    start();
    await quiet();
    expect(await SecureStore.getItemAsync("push_address")).toBeNull();
    act(() => back("active"));
    await waitFor(() => expect(sent()).toHaveLength(2));
    await quiet();
    act(() => back("active"));
    await quiet();
    expect(sent()).toHaveLength(2);
  });

  it("отказали — больше не спрашивает; разрешили в настройках — подключается сам", async () => {
    Notifications.requestPermissionsAsync.mockResolvedValue({ status: "denied" });
    start();
    await quiet();
    act(() => back("active"));
    await quiet();
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(sent()).toHaveLength(0);
    Notifications.getPermissionsAsync.mockResolvedValue({ status: "granted" });
    act(() => back("active"));
    await waitFor(() => expect(sent()).toHaveLength(1));
  });

  it("на выходе адрес уходит вместе с ключом — одной просьбой, пока ключ ещё действует", async () => {
    await SecureStore.setItemAsync("push_address", "ExponentPushToken[a]");
    await logout();
    expect(axios.post).toHaveBeenCalledTimes(1);
    const [url, body, config] = axios.post.mock.calls[0];
    expect(url).toContain("/api/logout");
    expect(body).toEqual({ pushToken: "ExponentPushToken[a]" });
    expect(config.headers.Authorization).toBe("Bearer ключ");
    expect(await SecureStore.getItemAsync("push_address")).toBeNull();
  });
});

describe("пришло, пока приложение открыто", () => {
  const keys = (type: string) => {
    const spy = jest.spyOn(client, "invalidateQueries");
    act(() => mockArrive.run?.({ request: { content: { data: { type } } } }));
    return spy.mock.calls.map(([f]) => f?.queryKey?.[0]);
  };

  it.each([
    ["delivery", "myDeliveries"],
    ["plan", "plans"],
    ["salary.paid", "myPayouts"],
    ["order.status_changed", "myOrders"],
  ])("%s — перечитано %s, колокол и список уведомлений", async (type, key) => {
    start();
    await quiet();
    expect(keys(type)).toEqual(expect.arrayContaining([key, "notifications", "notificationCounts"]));
  });
});
