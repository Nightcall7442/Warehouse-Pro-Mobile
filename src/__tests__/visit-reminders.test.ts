/**
 * Утреннее «Запланировано визитов: N».
 *
 * Было: ставилось только на сегодня и только если приложение открыли до девяти.
 * Агент открывает его уже в дороге — и напоминания не получал никогда. А тому,
 * кто вышел в восемь, телефон в девять говорил о чужих визитах.
 */
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  scheduleNotificationAsync: jest.fn(async () => "id"),
  cancelScheduledNotificationAsync: jest.fn(async () => {}),
  SchedulableTriggerInputTypes: { DATE: "date" },
  AndroidImportance: { HIGH: 4 },
}));
jest.mock("expo-router", () => ({ router: {} }));
jest.mock("../api", () => ({ getPlans: jest.fn(), registerPushToken: jest.fn() }));

import React from "react";
import { AppState } from "react-native";
import { act, renderHook } from "@testing-library/react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useTodayPlans } from "../hooks/useTodayPlans";
import { useVisitReminders } from "../hooks/useVisitReminders";
import { dayKey } from "../lib/dates";
import { useAuthStore } from "../store/auth";
import { useVisitQueue } from "../store/visit-queue";

const { scheduleNotificationAsync: schedule, cancelScheduledNotificationAsync: cancel } = require("expo-notifications") as Record<string, jest.Mock>;
const { getPlans } = require("../api") as { getPlans: jest.Mock };

const EVERY = ["performance", "queueMicrotask", "nextTick", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate", "requestAnimationFrame", "cancelAnimationFrame", "requestIdleCallback", "cancelIdleCallback", "hrtime"] as const;
const at = (when: string) => jest.useFakeTimers({ now: new Date(when), doNotFake: [...EVERY] });
/** Сколько визитов ждёт по дням; строка — этого дня не узнать. */
const days = (counts: Record<string, number | "нет связи">) => getPlans.mockImplementation(async (_who: unknown, date?: string) => {
  const n = counts[date ?? dayKey(new Date())] ?? 0;
  if (n === "нет связи") throw new Error("Network Error");
  return Array.from({ length: n + 1 }, (_, i) => ({ id: i + 1, status: i < n ? "planned" : "visited", planDate: date }));
});
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise(r => setTimeout(r, 15)); }); };
const run = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => React.createElement(QueryClientProvider, { client }, children);
  const shown = renderHook(() => useVisitReminders(), { wrapper });
  await settle();
  return { ...shown, client, wrapper };
};
const last = () => { const { identifier, content, trigger } = schedule.mock.calls.at(-1)[0]; return { identifier, body: content.body, day: dayKey(trigger.date), hour: trigger.date.getHours(), channelId: trigger.channelId }; };

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  useVisitQueue.setState({ actions: [] } as never);
  useAuthStore.setState({ user: { id: 1, name: "Агент", role: "agent" } as never, isAuthenticated: true, isLoading: false });
});
afterEach(() => jest.useRealTimers());

// 24 декабря 2026 — четверг, 26-е — суббота.
describe("напоминание о визитах", () => {
  it("до девяти — на сегодня: ждут только неотмеченные", async () => {
    at("2026-12-24T08:10:00");
    days({ "2026-12-24": 5, "2026-12-25": 9 });
    await run();
    expect(last()).toEqual({ identifier: "visit-summary-reminder", body: "Запланировано визитов: 5", day: "2026-12-24", hour: 9, channelId: "default" });
    // На завтра пока незачем и спрашивать.
    expect(getPlans).toHaveBeenCalledTimes(1);
  });

  it("открыли в дороге — на завтрашнее утро", async () => {
    at("2026-12-24T11:30:00");
    days({ "2026-12-24": 5, "2026-12-25": 1 });
    await run();
    expect(last()).toMatchObject({ body: "Запланирован 1 визит", day: "2026-12-25", hour: 9 });
  });

  // Со слежением программа не закрывается сутками, а дни брались один раз, при запуске: на второе утро ставить было уже нечего.
  it("программу не закрывали вторые сутки — напоминание встаёт и на следующее утро", async () => {
    const heard: ((state: string) => void)[] = [];
    const app = jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, fn: (state: string) => void) => { heard.push(fn); return { remove: () => {} }; }) as never);
    at("2026-12-24T11:30:00");
    days({ "2026-12-24": 5, "2026-12-25": 3, "2026-12-26": 2 });
    await run();
    expect(last()).toMatchObject({ body: "Запланировано визитов: 3", day: "2026-12-25" });
    at("2026-12-25T10:00:00");
    act(() => heard.forEach(fn => fn("active")));
    await settle();
    expect(last()).toMatchObject({ body: "Запланировано визитов: 2", day: "2026-12-26", hour: 9 });
    app.mockRestore();
  });

  it("утром сегодня визитов нет — ближайший день, где они есть", async () => {
    at("2026-12-26T08:00:00");
    days({ "2026-12-28": 7 });
    await run();
    expect(last()).toMatchObject({ body: "Запланировано визитов: 7", day: "2026-12-28" });
  });

  it("визитов впереди нет — прежнее напоминание снято", async () => {
    at("2026-12-24T11:30:00");
    days({ "2026-12-24": 5 });
    await run();
    expect(schedule).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledWith("visit-summary-reminder");
  });

  it("завтрашний день не загрузился — прежнее напоминание на месте", async () => {
    at("2026-12-24T11:30:00");
    days({ "2026-12-24": 5, "2026-12-25": "нет связи" });
    await run();
    expect(schedule).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
  });

  it("вышел — о его визитах телефон больше не говорит", async () => {
    at("2026-12-24T08:10:00");
    days({ "2026-12-24": 5 });
    await run();
    expect(cancel).not.toHaveBeenCalled();
    act(() => useAuthStore.setState({ user: null, isAuthenticated: false }));
    expect(cancel).toHaveBeenCalledWith("visit-summary-reminder");
  });

  it("пока неизвестно, кто вошёл, — ничего не снимается", async () => {
    at("2026-12-24T08:10:00");
    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: true });
    await run();
    expect(cancel).not.toHaveBeenCalled();
  });

  // Главную за день открывают сотню раз, а перечитывались с ней ещё три дня вперёд.
  it("перечитали сегодняшний маршрут — следующие дни не тронуты", async () => {
    at("2026-12-24T11:30:00");
    days({ "2026-12-24": 5 });
    const { client } = await run();
    expect(getPlans).toHaveBeenCalledTimes(4);
    await act(async () => { await client.invalidateQueries({ queryKey: ["plans"] }); });
    expect(getPlans).toHaveBeenCalledTimes(5);
  });

  it("наутро связи нет — маршрут, спрошенный с вечера, на месте", async () => {
    at("2026-12-24T20:00:00");
    days({ "2026-12-24": 5, "2026-12-25": 3 });
    const { unmount, wrapper } = await run();
    unmount();
    await AsyncStorage.clear();
    at("2026-12-25T07:40:00");
    days({ "2026-12-25": "нет связи" });
    const { result } = renderHook(() => useTodayPlans(), { wrapper });
    await settle();
    expect(result.current).toMatchObject({ failed: false, staleAt: new Date("2026-12-24T20:00:00").getTime() });
    expect(result.current.plans?.filter(p => p.status === "planned")).toHaveLength(3);
  });

  // Визиты на завтра ставят и поздно вечером: «визитов нет» утром было бы неправдой.
  it("с вечера на завтра было пусто, а наутро связи нет — «не загрузилось», а не «визитов нет»", async () => {
    at("2026-12-24T20:00:00");
    getPlans.mockResolvedValue([]);
    const { unmount, client, wrapper } = await run();
    expect(client.getQueryData(["plansAhead", "2026-12-25"])).toEqual([]);
    unmount();
    await AsyncStorage.clear();
    at("2026-12-25T07:40:00");
    days({ "2026-12-25": "нет связи" });
    const { result } = renderHook(() => useTodayPlans(), { wrapper });
    await settle();
    expect(result.current).toMatchObject({ plans: undefined, failed: true });
  });

  it("супервайзеру чужие визиты не считаются", async () => {
    at("2026-12-24T08:10:00");
    useAuthStore.setState({ user: { id: 1, name: "С", role: "supervisor" } as never });
    days({ "2026-12-24": 57 });
    await run();
    expect(getPlans).not.toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
  });
});
