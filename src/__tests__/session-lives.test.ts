/**
 * Вход: виден сразу, живёт сам и кончается честно.
 *
 * На плохой связи приложение по пятнадцать секунд стояло пустым, а то и дольше:
 * сперва ждало сервера, потом показывало профиль, который всё это время лежал
 * в телефоне. Ключ продлевали только при запуске и только в последние сутки
 * месяца — телефон, который не закрывают неделями, терял вход посреди смены.
 *
 * Нарочные поломки: ждать getMe() до показа — падает «сервер молчит»; продлевать
 * в последние сутки — «с половины срока»; не переспросить — «ответ потерялся»;
 * не сверять ключ перед записью — «вошёл другой»; запирать после показа —
 * «замок раньше экранов».
 */
const mockKeys: Record<string, string> = {};
let mockLocked = false;
jest.mock("../storage", () => ({
  SecureStore: {
    getItemAsync: jest.fn(async (k: string) => { if (mockLocked) throw new Error("User interaction is not allowed."); return mockKeys[k] ?? null; }),
    setItemAsync: jest.fn(async (k: string, v: string) => { mockKeys[k] = v; }),
    deleteItemAsync: jest.fn(async (k: string) => { delete mockKeys[k]; }),
  },
}));
jest.mock("../api", () => ({ API_BASE: "https://warehouse.example", getMe: jest.fn(), login: jest.fn(), logout: jest.fn(async () => { delete mockKeys.session_token; }) }));

import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { renderHook } from "@testing-library/react";
import * as LocalAuthentication from "expo-local-authentication";
import { getMe } from "../api";
import { useAutoLock } from "../hooks/useAutoLock";
import { useSessionCheck } from "../hooks/useSessionCheck";
import { isHalfSpent, renewSession } from "../lib/session";
import { useAuthStore, wakeSession } from "../store/auth";
import { useLockStore } from "../store/lock";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-24T05:00:00Z");
const ALI = { id: 7, name: "Али", email: "ali@firma.uz", role: "agent" };
const me = getMe as jest.Mock;
const net = jest.fn();

/** Ключ, как его выдаёт сервер: на тридцать дней, прожито — столько-то. */
function key(daysOld: number, mark = "a"): string {
  const iat = Math.floor((Date.now() - daysOld * DAY) / 1000);
  return ["h", Buffer.from(JSON.stringify({ iat, exp: iat + 30 * 86_400, mark })).toString("base64url"), "s"].join(".");
}
/** Ответа нет, пока не оборвут сами. */
const hangs = (_: string, { signal }: { signal: AbortSignal }) => new Promise((_ok, no) => { signal.addEventListener("abort", () => no(new Error("Aborted"))); });
const gives = (token: string) => ({ ok: true, status: 200, json: async () => ({ token }) });
const NEXT = "ключ-на-месяц";
const state = () => { const { user, isLoading, isAuthenticated, ended } = useAuthStore.getState(); return { who: user?.name, isLoading, isAuthenticated, ended }; };
const HERE = { who: "Али", isLoading: false, isAuthenticated: true, ended: null };
const refusal = Object.assign(new Error("401"), { response: { status: 401 } });

let wake: ((s: string) => void)[] = [];
beforeEach(async () => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] });
  await AsyncStorage.clear();
  for (const k of Object.keys(mockKeys)) delete mockKeys[k];
  mockLocked = false;
  mockKeys.session_token = key(1);
  mockKeys.cached_user = JSON.stringify(ALI);
  useAuthStore.setState({ user: null, isLoading: true, isAuthenticated: false, ended: null });
  useLockStore.setState({ locked: false });
  me.mockReset().mockResolvedValue(ALI);
  net.mockReset().mockResolvedValue(gives(NEXT));
  Object.defineProperty(globalThis, "fetch", { configurable: true, writable: true, value: net });
  wake = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, run: (s: string) => void) => {
    wake.push(run);
    return { remove: () => { wake = wake.filter(w => w !== run); } };
  }) as never);
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

const { hydrate } = useAuthStore.getState();

describe("запуск", () => {
  it("сервер молчит — своё приложение видно сразу", async () => {
    me.mockReturnValue(new Promise(() => {}));
    void hydrate();
    await jest.advanceTimersByTimeAsync(50);
    expect(state()).toEqual(HERE);
  });

  it("продление ключа повисло — экран его не ждёт", async () => {
    mockKeys.session_token = key(29);
    net.mockImplementation(hangs);
    const done = hydrate();
    await jest.advanceTimersByTimeAsync(50);
    expect(state()).toEqual(HERE);
    await jest.advanceTimersByTimeAsync(60_000);
    await done;
  });

  it("роль сменили в офисе — приложение узнаёт следом", async () => {
    me.mockResolvedValue({ ...ALI, role: "supervisor" });
    await hydrate();
    expect(useAuthStore.getState().user?.role).toBe("supervisor");
    expect(JSON.parse(mockKeys.cached_user).role).toBe("supervisor");
  });

  it("сервер вход отверг — экран входа знает, чей он был", async () => {
    me.mockRejectedValue(refusal);
    await hydrate();
    expect(state()).toEqual({ who: undefined, isLoading: false, isAuthenticated: false, ended: { email: "ali@firma.uz" } });
    expect(mockKeys).toEqual({});
  });

  it("пока сервер отвечал, вошёл другой — его не выбрасывает и под прежнего не подменяет", async () => {
    const other = { ...ALI, id: 8, name: "Бек" };
    for (const answer of [() => ALI, () => { throw refusal; }]) {
      mockKeys.session_token = key(1);
      mockKeys.cached_user = JSON.stringify(ALI);
      me.mockImplementationOnce(async () => {
        mockKeys.session_token = key(0, "other");
        mockKeys.cached_user = JSON.stringify(other);
        useAuthStore.setState({ user: other as never, isAuthenticated: true });
        return answer();
      });
      await hydrate();
      expect(state()).toEqual({ ...HERE, who: "Бек" });
      expect(JSON.parse(mockKeys.cached_user).name).toBe("Бек");
    }
  });

  it("профиля на телефоне нет и связи нет — экран входа, но ключ цел", async () => {
    delete mockKeys.cached_user;
    me.mockRejectedValue(new Error("Network Error"));
    await hydrate();
    expect(state()).toEqual({ who: undefined, isLoading: false, isAuthenticated: false, ended: null });
    expect(mockKeys.session_token).toBeDefined();
  });

  it("снимок, вложенный строкой, в хранилище ключей не кладём: профиль с ним не помещался", async () => {
    me.mockResolvedValue({ ...ALI, avatar: `data:image/jpeg;base64,${"A".repeat(90_000)}` });
    await hydrate();
    expect(JSON.parse(mockKeys.cached_user)).toEqual({ ...ALI, avatar: null });
    expect(useAuthStore.getState().user?.avatar).toHaveLength(90_023);
  });

  it("имя сменили в профиле — следующий запуск покажет новое", async () => {
    await hydrate();
    useAuthStore.getState().updateUser({ name: "Али Каримов" });
    await jest.advanceTimersByTimeAsync(0);
    expect(JSON.parse(mockKeys.cached_user).name).toBe("Али Каримов");
  });

  it("айфон разбудил приложение в кармане: ключи заперты — это не выход", async () => {
    Object.assign(Platform, { OS: "ios" });
    const now = jest.spyOn(AppState, "currentState", "get").mockReturnValue("background");
    try {
      mockLocked = true;
      await hydrate();
      expect(state()).toEqual({ who: undefined, isLoading: true, isAuthenticated: false, ended: null });
      mockLocked = false;
      now.mockReturnValue("active");
      for (const run of [...wake]) run("active");
      await jest.advanceTimersByTimeAsync(50);
      expect(state()).toEqual(HERE);
    } finally {
      Object.assign(Platform, { OS: "web" });
    }
  });
});

describe("замок при запуске", () => {
  const on = () => {
    mockKeys.biometric_enabled = "true";
    jest.spyOn(LocalAuthentication, "hasHardwareAsync").mockResolvedValue(true);
    jest.spyOn(LocalAuthentication, "isEnrolledAsync").mockResolvedValue(true);
  };

  it("телефон закрыл свёрнутое приложение сам — замок раньше экранов", async () => {
    on();
    await AsyncStorage.setItem("auto_lock_backgrounded_at", String(NOW - 3_600_000));
    const seen: boolean[] = [];
    const off = useAuthStore.subscribe(s => { if (s.isAuthenticated) seen.push(useLockStore.getState().locked); });
    await hydrate();
    off();
    expect(seen[0]).toBe(true);
  });

  it("разбудила система, человека рядом нет — решаем, когда он вернётся", async () => {
    on();
    await AsyncStorage.setItem("auto_lock_backgrounded_at", String(NOW - 3_600_000));
    const now = jest.spyOn(AppState, "currentState", "get").mockReturnValue("background");
    await hydrate();
    expect(useLockStore.getState().locked).toBe(false);
    const { unmount } = renderHook(() => useAutoLock());
    now.mockReturnValue("active");
    for (const run of [...wake]) run("active");
    await jest.advanceTimersByTimeAsync(10);
    expect(useLockStore.getState().locked).toBe(true);
    unmount();
  });

  it("отошли на минуту — не запирает; никто не вошёл — запирать нечего", async () => {
    on();
    await AsyncStorage.setItem("auto_lock_backgrounded_at", String(NOW - 60_000));
    await hydrate();
    expect(useLockStore.getState().locked).toBe(false);
    delete mockKeys.session_token;
    await AsyncStorage.setItem("auto_lock_backgrounded_at", String(NOW - 3_600_000));
    await hydrate();
    expect(useLockStore.getState().locked).toBe(false);
  });
});

describe("продление ключа", () => {
  it("с половины срока, а не в последние сутки", async () => {
    expect([1, 14, 16, 29].map(d => isHalfSpent(key(d)))).toEqual([false, false, true, true]);
    expect(isHalfSpent("не ключ")).toBe(false);
    mockKeys.session_token = key(16);
    await hydrate();
    expect(net).toHaveBeenCalledWith("https://warehouse.example/api/refresh-token", expect.objectContaining({ headers: expect.objectContaining({ Authorization: `Bearer ${key(16)}` }) }));
    expect(mockKeys.session_token).toBe(NEXT);
  });

  it("свежий ключ не трогаем", async () => {
    await renewSession();
    expect(net).not.toHaveBeenCalled();
  });

  it("ответ потерялся — переспрашиваем, пока сервер ещё принимает прежний ключ", async () => {
    mockKeys.session_token = key(20);
    net.mockRejectedValueOnce(new Error("Network request failed")).mockResolvedValueOnce({ ok: false, status: 503 })
      .mockImplementationOnce(hangs);
    const done = renewSession();
    await jest.advanceTimersByTimeAsync(59_000);
    await done;
    expect(net).toHaveBeenCalledTimes(4);
    expect(mockKeys.session_token).toBe(NEXT);
  });

  it("сервер отказал или связи так и нет — остаёмся с прежним и не долбим", async () => {
    const old = key(20);
    mockKeys.session_token = old;
    net.mockResolvedValue({ ok: false, status: 401 });
    await renewSession();
    expect(net).toHaveBeenCalledTimes(1);
    net.mockReset().mockRejectedValue(new Error("Network request failed"));
    const done = renewSession();
    await jest.advanceTimersByTimeAsync(120_000);
    await done;
    expect(net).toHaveBeenCalledTimes(4);
    expect(mockKeys.session_token).toBe(old);
  });

  it("пока продлевали, человек вышел или вошёл другой — его ключ не затираем", async () => {
    for (const now of [undefined, key(0, "other")]) {
      mockKeys.session_token = key(20);
      net.mockImplementationOnce(async () => {
        if (now) mockKeys.session_token = now; else delete mockKeys.session_token;
        return gives(key(0, "late"));
      });
      await renewSession();
      expect(mockKeys.session_token).toBe(now);
    }
  });

  it("два повода сразу — один запрос", async () => {
    mockKeys.session_token = key(20);
    await Promise.all([renewSession(), renewSession()]);
    expect(net).toHaveBeenCalledTimes(1);
  });
});

it("вернулись в приложение — сверка не чаще раза в десять минут", async () => {
  await hydrate();
  me.mockClear();
  const { unmount } = renderHook(() => useSessionCheck());
  const back = async (minutes: number) => { jest.setSystemTime(Date.now() + minutes * 60_000); for (const run of [...wake]) run("active"); await jest.advanceTimersByTimeAsync(0); };
  await back(5);
  expect(me).toHaveBeenCalledTimes(0);
  await back(6);
  expect(me).toHaveBeenCalledTimes(1);
  await back(3);
  expect(me).toHaveBeenCalledTimes(1);
  unmount();
  await back(60);
  expect(me).toHaveBeenCalledTimes(1);
});

describe("вход по отпечатку", () => {
  const { loginWithBiometric } = useAuthStore.getState();

  it("без связи — под тем же человеком, а не «сессия истекла»", async () => {
    me.mockRejectedValue(new Error("Network Error"));
    expect(await loginWithBiometric()).toBe(true);
    expect(state()).toEqual(HERE);
  });

  it("ключа больше нет — нет и входа; чей он был, неизвестно и связи нет — ошибка связи", async () => {
    me.mockRejectedValue(new Error("Network Error"));
    delete mockKeys.cached_user;
    await expect(loginWithBiometric()).rejects.toThrow("Network Error");
    delete mockKeys.session_token;
    expect(await loginWithBiometric()).toBe(false);
  });
});

it("разбудила система: чьи очереди — известно и без экранов, но без ключа — ничьи", async () => {
  await wakeSession();
  expect(useAuthStore.getState().user?.id).toBe(7);
  useAuthStore.setState({ user: null });
  delete mockKeys.session_token;
  await wakeSession();
  expect(useAuthStore.getState().user).toBeNull();
});
