/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Точки GPS и вход в систему: сессия кончается, экран заперт, ответ теряется.
 *
 * Настоящие: сетевой слой с перехватчиком 401, стор входа, буфер GPS и сама
 * фоновая задача. Подменён только сервер (axios) — как в keep-own-work.test.
 *
 * Нарочные поломки: держать буфер запертым до ответа сервера — «вечное
 * ожидание»; слать без ключа — «заблокированный iPhone»; класть точку на диск
 * после отказа — «точка лежит на диске ДО отправки».
 */
type Reply = "ok" | "lost" | "offline" | 401;
const mockNet = {
  /** Что ответить на очередную точку; по умолчанию — принято. */
  plan: [] as Reply[],
  fallback: "ok" as Reply,
  /** Что сервер ЗАПИСАЛ в agent_locations — по порядку, то есть по id. */
  rows: [] as { lat: number; recordedAt?: string; auth: string | null }[],
  /** Все запросы с заголовком входа. */
  tried: [] as { procedure: string; auth: string | null }[],
};

jest.mock("axios", () => {
  const h: { req?: (c: any) => Promise<any>; err?: (e: any) => Promise<any> } = {};
  const call = async (url: string, body?: any) => {
    const cfg = await h.req!({ url, headers: {} });
    const fail = (extra: object) => h.err!(Object.assign(new Error("Network Error"), { config: { url, headers: cfg.headers } }, extra));
    const procedure = url.replace(/^\//, "").split("?")[0];
    const auth = (cfg.headers.Authorization as string | undefined) ?? null;
    mockNet.tried.push({ procedure, auth });
    const denied = () => fail({ response: { status: 401, data: { error: { json: { message: "UNAUTHORIZED" } } } } });
    // Без токена настоящий сервер отвечает 401 (api/middleware.ts, requireAuth).
    if (!auth) return denied();
    const reply = procedure === "agent.saveLocations" ? (mockNet.plan.shift() ?? mockNet.fallback) : "ok";
    if (reply === 401) return denied();
    if (reply === "offline") return fail({});
    if (procedure === "agent.saveLocations") {
      for (const p of body.json.points) {
        // Повтор той же точки сервер узнаёт по секунде съёмки и пропускает (web api/services/agent-points).
        if (!mockNet.rows.some(r => r.recordedAt === p.recordedAt)) mockNet.rows.push({ lat: Number(p.lat), recordedAt: p.recordedAt, auth });
      }
    }
    // Точка записана, а ответ потерялся по дороге (обрыв, таймаут 15 с).
    if (reply === "lost") return fail({ code: "ECONNABORTED" });
    return { status: 200, data: { result: { data: { json: { success: true } } } } };
  };
  const instance = {
    interceptors: {
      request: { use: (fn: any) => { h.req = fn; } },
      response: { use: (_ok: unknown, onError: any) => { h.err = onError; } },
    },
    get: (url: string) => call(url),
    post: (url: string, body: unknown) => call(url, body),
  };
  const stub = { create: () => instance, isAxiosError: () => true };
  return { __esModule: true, default: stub, ...stub };
});
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { version: "test" } } }));

/** Связка ключей телефона: locked — экран iPhone погашен и заперт. */
const mockKeychain = { values: {} as Record<string, string>, locked: false };
jest.mock("../storage", () => ({
  SecureStore: {
    getItemAsync: async (k: string) => {
      // expo-secure-store на iOS: errSecInteractionNotAllowed — чтение бросает.
      if (mockKeychain.locked) throw new Error("User interaction is not allowed.");
      return mockKeychain.values[k] ?? null;
    },
    setItemAsync: async (k: string, v: string) => { mockKeychain.values[k] = v; },
    deleteItemAsync: async (k: string) => { delete mockKeychain.values[k]; },
  },
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as TaskManager from "expo-task-manager";
import { useAuthStore } from "../store/auth";
import { bufferLocation, flushPendingLocations } from "../backgroundLocation";

// Обработчик фоновой задачи — тот самый, что отдан системе при загрузке модуля.
const task = (TaskManager.defineTask as jest.Mock).mock.calls.find(([name]) => name === "background-location-task")![1] as
  (event: { data: unknown; error: null }) => Promise<void>;

const T0 = Date.parse("2026-12-23T05:00:00.000Z"); // 10:00 по Ташкенту
const pt = (n: number) => ({ lat: 41 + n / 1000, lng: 69.24, accuracy: 10, recordedAt: new Date(T0 + n * 60_000).toISOString() });
/** Точка от системы: снята в T0 + n минут. */
const fix = (n: number) => ({ coords: { latitude: 41 + n / 1000, longitude: 69.24, accuracy: 10 }, timestamp: T0 + n * 60_000 });
const deliver = (...n: number[]) => task({ data: { locations: n.map(fix) }, error: null });
const stored = async () => (JSON.parse((await AsyncStorage.getItem("pending_locations")) ?? "[]") as { lat: number }[]).map(p => p.lat);

/** Сколько ждём обещание, прежде чем назвать его зависшим навсегда. */
const settles = (p: Promise<unknown>, ms = 2_000) =>
  Promise.race([p.then(() => "закончилось", () => "закончилось"), new Promise(r => { setTimeout(() => r("зависло"), ms); })]);

beforeEach(async () => {
  Object.assign(mockNet, { plan: [], fallback: "ok", rows: [], tried: [] });
  Object.assign(mockKeychain, { values: { session_token: "tok", cached_user: JSON.stringify({ id: 7, role: "agent" }) }, locked: false });
  await AsyncStorage.clear();
  await AsyncStorage.setItem("gps_owner", "7");
  await AsyncStorage.setItem("gps_auto_track:7", "true");
  useAuthStore.setState({ user: { id: 7, name: "Агент", role: "agent" } as any, isAuthenticated: true, isLoading: false });
});

describe("заблокированный iPhone", () => {
  it("ключи заперты экраном — точка ждёт в буфере, а не уходит без токена", async () => {
    mockKeychain.locked = true;
    await deliver(1);
    expect(mockNet.tried.filter(r => r.auth === null)).toEqual([]);
    expect(await stored()).toEqual([pt(1).lat]);
  });

  it("точка в кармане не выбрасывает человека из учётной записи и не выключает слежение", async () => {
    mockKeychain.locked = true;
    await deliver(1);
    mockKeychain.locked = false;
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(await AsyncStorage.getItem("gps_auto_track:7")).toBe("true");
  });
});

describe("точка не теряется и не двоится", () => {
  it("точка лежит на диске ДО отправки: приложение могут убить, пока висит запрос", async () => {
    let onDisk: number[] | null = null;
    const push = mockNet.rows.push.bind(mockNet.rows);
    // Миг, когда запрос уже ушёл, а ответа ещё нет.
    mockNet.rows.push = (...rows: any[]) => { void stored().then(s => { onDisk = s; }); return push(...rows); };
    await deliver(1);
    await new Promise(r => { setTimeout(r, 5); });
    expect(onDisk).toEqual([pt(1).lat]);
  });

  it("ответ потерялся — при повторе сервер получает признак, что это та же точка", async () => {
    // Точка записана на сервере, ответ не дошёл. Повтор обязан нести время
    // съёмки — по нему сервер узнаёт, что эту точку уже записал.
    mockNet.plan = ["lost"];
    await deliver(1);
    await flushPendingLocations();
    expect(mockNet.tried.filter(r => r.procedure === "agent.saveLocations")).toHaveLength(2);
    expect(mockNet.rows.map(r => r.lat)).toEqual([pt(1).lat]);
    expect(await stored()).toEqual([]);
  });

  it("убили посреди выливания — принятая порция не уходит второй раз", async () => {
    await bufferLocation(...Array.from({ length: 250 }, (_, i) => pt(i)));
    const disk: number[] = [];
    const push = mockNet.rows.push.bind(mockNet.rows);
    mockNet.rows.push = (...rows: any[]) => { void stored().then(s => { disk.push(s.length); }); return push(...rows); };
    await flushPendingLocations();
    // К отправке второй порции первые двести уже приняты — на диске их быть не должно.
    expect(disk[0]).toBe(250);
    expect(disk[200]).toBe(50);
  });
});

describe("после дороги без связи", () => {
  it("последней на сервер приходит самая свежая точка — карта берёт её по max(id)", async () => {
    // 30 точек накоплено без связи, потом сеть вернулась и пришла живая.
    await bufferLocation(...Array.from({ length: 30 }, (_, i) => pt(i + 1)));
    await deliver(40);
    const last = mockNet.rows[mockNet.rows.length - 1];
    expect(last.recordedAt).toBe(pt(40).recordedAt);
  }, 15_000);
});

// Последним: зависание не проходит само, и очередь буфера в этом файле
// остаётся запертой до конца — ровно как у человека до перезапуска.
describe("сессия кончилась, пока выливался буфер", () => {
  it("401 на точке из буфера — экран входа, а не вечное ожидание", async () => {
    await bufferLocation(pt(1), pt(2));
    mockNet.fallback = 401;
    expect(await settles(flushPendingLocations())).toBe("закончилось");
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });
});
