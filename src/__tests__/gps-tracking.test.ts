/**
 * Слежение держится само: вход, перезагрузка, обновление, выключенный GPS.
 *
 * На карте у руководителя человек пропадал до конца смены от любой мелочи:
 * вошёл заново — флаг стёрт; перезагрузил телефон — задача числится, а точек
 * нет; закрыл приложение — система разбудила его, задачи не нашла и сняла
 * слежение совсем. Экран при этом показывал «активно».
 *
 * Нарочные поломки: не поднимать съёмку, когда задача числится, — падает
 * «после перезагрузки»; держать согласие одно на телефон — «сменщик»; спросить
 * разрешение при входе — «ничего не спрашивает»; не проверять, кто вошёл, после
 * окна «разрешить?» — «вышел, пока спрашивали».
 */
jest.mock("../lib/visit-ping", () => ({ sendVisitPing: jest.fn(async () => {}) }));
jest.mock("../api", () => ({ saveLocation: jest.fn(async () => {}), saveLocations: jest.fn(async () => {}) }));

import { readFileSync } from "node:fs";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import * as api from "../api";
import { sendVisitPing } from "../lib/visit-ping";
import { useTrackStore } from "../store/tracking";
import { keepTracking, setTracking, stopBackgroundTracking } from "../backgroundLocation";

const start = Location.startLocationUpdatesAsync as jest.Mock;
const stop = Location.stopLocationUpdatesAsync as jest.Mock;
const askNear = Location.requestForegroundPermissionsAsync as jest.Mock;
const askAlways = Location.requestBackgroundPermissionsAsync as jest.Mock;
const near = Location.getForegroundPermissionsAsync as jest.Mock;
const always = Location.getBackgroundPermissionsAsync as jest.Mock;
const service = Location.hasServicesEnabledAsync as jest.Mock;
const known = TaskManager.isTaskRegisteredAsync as jest.Mock;
const task = (TaskManager.defineTask as jest.Mock).mock.calls.find(([name]) => name === "background-location-task")![1] as (e: { data: unknown; error: null }) => Promise<void>;

const status = () => useTrackStore.getState().status;
const signIn = (id: number) => AsyncStorage.setItem("gps_owner", String(id));
const flag = (id: number) => AsyncStorage.getItem(`gps_auto_track:${id}`);

beforeEach(async () => {
  jest.useFakeTimers({ now: Date.parse("2026-12-24T05:00:00Z"), doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] });
  await stopBackgroundTracking();
  jest.clearAllMocks();
  near.mockResolvedValue({ status: "granted" });
  always.mockResolvedValue({ status: "granted" });
  askNear.mockResolvedValue({ status: "granted" });
  askAlways.mockResolvedValue({ status: "granted" });
  service.mockResolvedValue(true);
  start.mockResolvedValue(undefined);
  known.mockResolvedValue(true);
  await AsyncStorage.clear();
  await signIn(7);
});
afterEach(() => { jest.useRealTimers(); });

describe("задача для системы", () => {
  it("объявлена раньше экранов: разбуженное приложение их не открывает", () => {
    const entry = readFileSync("index.js", "utf8").split("\n").filter(l => l.startsWith("import"));
    expect(entry[0]).toContain("./src/backgroundLocation");
    expect(entry[1]).toContain("expo-router/entry");
    expect(JSON.parse(readFileSync("package.json", "utf8")).main).toBe("index.js");
  });

  it("точки от системы уходят одной пачкой, с их собственным временем", async () => {
    const at = Date.now();
    const fix = (min: number, over = {}) => ({ coords: { latitude: 41 + min / 1000, longitude: 69.2, accuracy: 10, ...over }, timestamp: at + min * 60_000 });
    await task({ data: { locations: [fix(0), fix(1), fix(3), fix(6, { accuracy: -1 })] }, error: null });
    const [points] = (api.saveLocations as jest.Mock).mock.calls[0];
    // Вторая — раньше обещанных двух минут; у последней место неизвестно.
    expect(points.map((p: { recordedAt: string }) => p.recordedAt)).toEqual([0, 3].map(m => new Date(at + m * 60_000).toISOString()));
    expect(points[0]).toMatchObject({ batteryLevel: 100, ownerId: 7 });
  });
});

describe("человек включает сам", () => {
  it("спрашивает доступ и запускает съёмку", async () => {
    near.mockResolvedValue({ status: "undetermined" });
    always.mockResolvedValue({ status: "undetermined" });
    await setTracking(7, true);
    expect(askNear.mock.invocationCallOrder[0]).toBeLessThan(askAlways.mock.invocationCallOrder[0]);
    expect(start).toHaveBeenCalledTimes(1);
    expect(status()).toEqual({ on: true, always: true, trouble: null });
    expect(await flag(7)).toBe("true");
  });

  it("«Всегда» не разрешил — слежение всё равно идёт, но сказано, что неполное", async () => {
    always.mockResolvedValue({ status: "denied" });
    askAlways.mockResolvedValue({ status: "denied" });
    await setTracking(7, true);
    expect(start).toHaveBeenCalledTimes(1);
    expect(status()).toEqual({ on: true, always: false, trouble: null });
  });

  /*
    «Сберегающая» точность на Android — вышки и Wi-Fi без спутников: за городом
    километр, а хуже двухсот метров сервер точку не берёт. Переключатель горел,
    на карте не было ничего.
  */
  it("на Android место — со спутников, раз в две минуты; iPhone решает сам", async () => {
    await setTracking(7, true);
    expect(start.mock.calls[0][1]).toMatchObject({ accuracy: Location.Accuracy.Balanced, timeInterval: 120_000, distanceInterval: 50 });
    await setTracking(7, false);
    const os = jest.replaceProperty(Platform, "OS", "android");
    try {
      await setTracking(7, true);
      expect(start.mock.calls[1][1]).toMatchObject({ accuracy: Location.Accuracy.High, timeInterval: 120_000, distanceInterval: 0 });
    } finally { os.restore(); }
  });

  it("разрешил только примерное место — спросим точное; не дал — следим, но не говорим «работает»", async () => {
    near.mockResolvedValue({ status: "granted", android: { accuracy: "coarse" } });
    askNear.mockResolvedValue({ status: "granted", android: { accuracy: "coarse" } });
    await setTracking(7, true);
    expect(askNear).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
    expect(status()).toEqual({ on: true, always: true, trouble: "rough" });
    // Сами, без нажатия, — не спрашиваем.
    await keepTracking(7);
    expect(askNear).toHaveBeenCalledTimes(1);
    // Переключил в настройках — при возврате в приложение это уже видно.
    near.mockResolvedValue({ status: "granted", android: { accuracy: "fine" } });
    await keepTracking(7);
    expect(status()).toEqual({ on: true, always: true, trouble: null });
  });

  it("выключил — съёмка снята сразу и сама не вернётся", async () => {
    await setTracking(7, true);
    await setTracking(7, false);
    expect(stop).toHaveBeenCalledWith("background-location-task");
    start.mockClear();
    await keepTracking(7);
    expect(start).not.toHaveBeenCalled();
    expect(useTrackStore.getState()).toMatchObject({ wants: false, status: null });
  });

  it("вышел, пока телефон спрашивал разрешение, — за ушедшим не следят", async () => {
    near.mockResolvedValue({ status: "undetermined" });
    askNear.mockImplementation(async () => { await AsyncStorage.removeItem("gps_owner"); return { status: "granted" }; });
    await setTracking(7, true);
    expect(stop).toHaveBeenCalled();
    expect(status()).toBeNull();
  });
});

describe("слежение возвращается само", () => {
  beforeEach(async () => { await AsyncStorage.setItem("gps_auto_track:7", "true"); });

  it("после перезагрузки телефона: задача числится, но съёмку надо поднять заново", async () => {
    await keepTracking(7);
    expect(start).toHaveBeenCalledTimes(1);
    expect(status()?.on).toBe(true);
  });

  it("но не на каждый возврат в приложение — раз в десять минут", async () => {
    for (let i = 0; i < 5; i++) await keepTracking(7);
    expect(start).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(10 * 60_000);
    await keepTracking(7);
    expect(start).toHaveBeenCalledTimes(2);
  });

  it("само ничего не спрашивает, даже без разрешения", async () => {
    near.mockResolvedValue({ status: "denied" });
    always.mockResolvedValue({ status: "denied" });
    await keepTracking(7);
    expect(askNear).not.toHaveBeenCalled();
    expect(askAlways).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    expect(status()).toEqual({ on: false, always: false, trouble: "permission" });
    // Желание остаётся: разрешит в настройках, вернётся — и слежение пойдёт.
    near.mockResolvedValue({ status: "granted" });
    await keepTracking(7);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("геолокация выключена в телефоне — включат шторкой, и слежение пойдёт без захода в приложение", async () => {
    service.mockResolvedValue(false);
    await keepTracking(7);
    expect(status()?.trouble).toBe("service");
    service.mockResolvedValue(true);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(start).toHaveBeenCalledTimes(1);
    expect(status()?.on).toBe(true);
  });

  it("система следить отказалась — точка раз в пять минут, и только пока отказ в силе", async () => {
    start.mockRejectedValue(new Error("no play services"));
    await keepTracking(7);
    expect(status()?.trouble).toBe("failed");
    await jest.advanceTimersByTimeAsync(11 * 60_000);
    expect(sendVisitPing).toHaveBeenCalledTimes(2);
    start.mockResolvedValue(undefined);
    await keepTracking(7);
    await jest.advanceTimersByTimeAsync(20 * 60_000);
    expect(sendVisitPing).toHaveBeenCalledTimes(2);
  });
});

describe("чьё согласие", () => {
  it("вышел и вошёл снова — согласие на месте; сменщику оно не достаётся", async () => {
    await setTracking(7, true);
    await stopBackgroundTracking();
    expect(await flag(7)).toBe("true");
    start.mockClear();

    await signIn(8);
    await keepTracking(8);
    expect(start).not.toHaveBeenCalled();
    expect(useTrackStore.getState().wants).toBe(false);

    await signIn(7);
    await keepTracking(7);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("включённое в прежней версии не теряется при обновлении", async () => {
    await AsyncStorage.setItem("gps_auto_track", "true");
    await keepTracking(7);
    expect(start).toHaveBeenCalledTimes(1);
    expect(await flag(7)).toBe("true");
    expect(await AsyncStorage.getItem("gps_auto_track")).toBeNull();
  });
});
