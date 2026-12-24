/**
 * Последнее нажатое уведомление в вебе не спрашивается.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * На каждой загрузке веб-сборки (стенд, снимки для App Store) в консоль
 * падало «ExpoNotifications.getLastNotificationResponse is not available on
 * web» — необработанный отказ промиса. В вебе нажатых уведомлений не бывает.
 *
 * ── Что проверяется ─────────────────────────────────────────────────────────
 *
 * Настоящий хук usePushNotifications:
 *   · в вебе вызова нет;
 *   · на телефоне он есть, и свежее нажатие по-прежнему ведёт к заказу;
 *   · отказ нативной части не роняет хук необработанным промисом.
 *
 * Нарочная поломка: убрать проверку Platform.OS — падает первая проверка.
 */
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ status: "denied" })),
  requestPermissionsAsync: jest.fn(async () => ({ status: "denied" })),
  getExpoPushTokenAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponseAsync: jest.fn(),
  AndroidImportance: { HIGH: 4 },
}));
const mockAbove = { tabs: false };
jest.mock("expo-router", () => ({ router: { push: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), canDismiss: () => mockAbove.tabs } }));
jest.mock("../api", () => ({ registerPushToken: jest.fn() }));

import React from "react";
import { renderHook as render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Platform } from "react-native";
import { useAuthStore } from "../store/auth";
import { usePushNotifications, openNotification } from "../hooks/usePushNotifications";
import { SecureStore } from "../storage";

const Notifications = require("expo-notifications");
const { router } = require("expo-router");
const realOS = Platform.OS;
const renderHook = (hook: () => void) => render(hook, { wrapper: ({ children }) => React.createElement(QueryClientProvider, { client: new QueryClient() }, children) });

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ isAuthenticated: true, user: { id: 1, name: "Агент", role: "agent" } as never });
});
afterEach(() => { (Platform as { OS: string }).OS = realOS; });

const tap = (date: number, identifier = `n-${date}`) => ({ notification: { date, request: { identifier, content: { data: { type: "order.delivered", orderId: 42 } } } } });

describe("последнее нажатое уведомление", () => {
  it("в вебе не спрашивается вовсе", async () => {
    (Platform as { OS: string }).OS = "web";
    Notifications.getLastNotificationResponseAsync.mockRejectedValue(new Error("not available on web"));
    renderHook(() => usePushNotifications());
    await waitFor(() => expect(Notifications.addNotificationResponseReceivedListener).toHaveBeenCalled());
    expect(Notifications.getLastNotificationResponseAsync).not.toHaveBeenCalled();
  });

  it("на телефоне спрашивается, и свежее нажатие открывает заказ", async () => {
    (Platform as { OS: string }).OS = "ios";
    Notifications.getLastNotificationResponseAsync.mockResolvedValue(tap(Date.now()));
    renderHook(() => usePushNotifications());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/order/42"));
  });

  it("пролежавшее уведомление открывается, если приложение запустили им, и только один раз", async () => {
    // Нарочная поломка: верни сравнение date со временем — перехода не будет.
    (Platform as { OS: string }).OS = "android";
    await SecureStore.setItemAsync("push_last_opened", "n-old");
    Notifications.getLastNotificationResponseAsync.mockResolvedValue(tap(Date.now() - 3_600_000, "n-new"));
    renderHook(() => usePushNotifications());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/order/42"));
    renderHook(() => usePushNotifications());
    await new Promise(r => setTimeout(r, 20));
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it("отказ нативной части не оставляет необработанного промиса", async () => {
    (Platform as { OS: string }).OS = "android";
    const unhandled = jest.fn();
    process.on("unhandledRejection", unhandled);
    Notifications.getLastNotificationResponseAsync.mockRejectedValue(new Error("native module missing"));
    renderHook(() => usePushNotifications());
    await waitFor(() => expect(Notifications.getLastNotificationResponseAsync).toHaveBeenCalled());
    await new Promise(r => setTimeout(r, 20));
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("куда ведёт нажатие", () => {
  // Нарочная поломка: убери любой case — его вид уедет в список уведомлений.
  it.each([
    [{ type: "order", orderId: 7 }, "/order/7"],
    [{ type: "order.status_changed", orderId: 7 }, "/order/7"],
    [{ type: "order.failed", orderId: 7 }, "/order/7"],
    [{ type: "salary.paid", kind: "salary" }, "/salary"],
    [{ type: "что-то новое" }, "/notifications"],
    [undefined, "/notifications"],
  ])("%j → %s", (data, path) => {
    openNotification(data as never);
    expect(router.push).toHaveBeenCalledWith(path);
  });

  it.each([
    [{ type: "delivery", orderId: 7 }, "/(tabs)/deliveries"],
    [{ type: "order" }, "/(tabs)/orders"],
    [{ type: "plan" }, "/(tabs)/plan"],
    [{ type: "visit_reminder" }, "/(tabs)/plan"],
  ])("%j → вкладка %s: возвратом к ней, а не вторым набором вкладок сверху", (data, path) => {
    mockAbove.tabs = true;
    openNotification(data as never);
    expect(router.dismissTo).toHaveBeenCalledWith(path);
    mockAbove.tabs = false;
    openNotification(data as never);
    expect(router.navigate).toHaveBeenCalledWith(path);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("перенесли визит, а нажал начальник — планы людей; кому показать нечего — список", () => {
    useAuthStore.setState({ user: { id: 1, name: "С", role: "supervisor" } as never });
    openNotification({ type: "plan" });
    expect(router.push).toHaveBeenLastCalledWith("/team/plans");
    useAuthStore.setState({ user: { id: 1, name: "К", role: "courier" } as never });
    openNotification({ type: "plan" });
    expect(router.push).toHaveBeenLastCalledWith("/notifications");
  });
});
