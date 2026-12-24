/**
 * Точки GPS: на диск, пачкой на сервер, с диска — только принятое.
 *
 * Буфер трогают четверо: фоновая задача на каждую точку от системы, ручная
 * точка с экрана, точка при отметке визита и проход синхронизации при возврате
 * связи. Два одновременных «прочитать → отправить → записать остаток» теряли
 * точки: последний писатель затирал то, что дописал первый, — дыра в маршруте,
 * которую нечем восстановить.
 *
 * Нарочные поломки: ждать сервер под замком буфера — падает «пока сервер
 * думает»; считать отказом 403 или 500 — «точка ждёт»; не делить пачку —
 * «одна негодная»; не проверять хозяина перед порцией — «вошёл сменщик».
 */
jest.mock("../api", () => ({ saveLocation: jest.fn(), saveLocations: jest.fn() }));

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as api from "../api";
import { bufferLocation, flushPendingLocations, keepWorthy, lastPointAt, sendPoints, settleUnownedPoints, waitingPoints, type PendingPoint } from "../lib/track-points";

const batch = api.saveLocations as jest.Mock;
const single = api.saveLocation as jest.Mock;
const T0 = Date.parse("2026-12-24T05:00:00.000Z");
/** Снята в T0 + n минут, n × 100 метров к северу. */
const pt = (n: number, over: Partial<PendingPoint> = {}): PendingPoint => ({ lat: 41 + n * 0.0009, lng: 69.24, accuracy: 10, recordedAt: new Date(T0 + n * 60_000).toISOString(), ...over });
const many = (n: number) => Array.from({ length: n }, (_, i) => pt(i));
const onDisk = async () => JSON.parse((await AsyncStorage.getItem("pending_locations")) ?? "[]") as PendingPoint[];
const stored = async () => (await onDisk()).map(p => p.lat);
const sentLats = () => batch.mock.calls.flatMap(([points]) => (points as PendingPoint[]).map(p => p.lat));
const tick = () => new Promise<void>(r => { setTimeout(r, 1); });
const refusal = (status: number) => Object.assign(new Error("нет"), { response: { status } });
const signIn = (id: number) => AsyncStorage.setItem("gps_owner", String(id));

beforeEach(async () => {
  batch.mockReset().mockResolvedValue(undefined);
  single.mockReset().mockResolvedValue(undefined);
  await AsyncStorage.clear();
  // Вошедший агент: без него точке некого назвать хозяином, и буфер её не берёт.
  await signIn(7);
});

describe("буфер точек", () => {
  it("одновременные записи не затирают друг друга", async () => {
    await Promise.all([bufferLocation(pt(1)), bufferLocation(pt(2)), bufferLocation(pt(3))]);
    expect(await stored()).toEqual([pt(1).lat, pt(2).lat, pt(3).lat]);
    expect(await waitingPoints()).toBe(3);
  });

  it("пока сервер думает, новая точка ложится на диск и не теряется", async () => {
    await bufferLocation(pt(1), pt(2));
    let release!: () => void;
    batch.mockImplementationOnce(() => new Promise<void>(r => { release = r; }));
    const flushing = flushPendingLocations();
    while (batch.mock.calls.length === 0) await tick();
    // Ответа ещё нет, а запись уже прошла: буфер на время запроса не заперт.
    await bufferLocation(pt(3));
    expect(await stored()).toHaveLength(3);
    release();
    await flushing;
    // И уходит следом, тем же проходом.
    expect(sentLats()).toEqual([pt(1).lat, pt(2).lat, pt(3).lat]);
    expect(await stored()).toEqual([]);
  });

  it("пачка несёт всё, что снято: время, заряд и признак подмены", async () => {
    const full = pt(7, { batteryLevel: 40, mocked: true });
    await bufferLocation(full);
    await flushPendingLocations();
    expect(batch.mock.calls[0][0]).toEqual([expect.objectContaining(full)]);
    expect(await stored()).toEqual([]);
  });

  it("уходит по двести, старые вперёд", async () => {
    await bufferLocation(...many(450));
    expect(await flushPendingLocations()).toBeNull();
    expect(batch.mock.calls.map(([p]) => p.length)).toEqual([200, 200, 50]);
    expect(sentLats()).toEqual(many(450).map(p => p.lat));
  });
});

describe("чей отказ — точки или связи", () => {
  it.each([undefined, 401, 403, 408, 429, 500, 503])("ответ %s — точка ждёт", async (status) => {
    await bufferLocation(pt(1), pt(2));
    const why = status ? refusal(status) : new Error("Network Error");
    batch.mockRejectedValue(why);
    expect(await flushPendingLocations()).toBe(why);
    expect(batch).toHaveBeenCalledTimes(1);
    expect(await stored()).toHaveLength(2);
  });

  it("одна негодная не держит остальных и сама не остаётся", async () => {
    const bad = pt(5);
    batch.mockImplementation(async (points: PendingPoint[]) => { if (points.some(p => p.lat === bad.lat)) throw refusal(400); });
    await bufferLocation(...many(9));
    await flushPendingLocations();
    expect(await stored()).toEqual([]);
    const taken = batch.mock.calls.filter(([points]) => !points.some((p: PendingPoint) => p.lat === bad.lat)).flatMap(([points]) => points.map((p: PendingPoint) => p.lat));
    expect(taken.sort()).toEqual(many(9).map(p => p.lat).filter(l => l !== bad.lat).sort());
  });

  it("сервер ещё не умеет пачкой — по одной, не больше двадцати за проход", async () => {
    batch.mockRejectedValue(refusal(404));
    const real = global.setTimeout;
    // Паузы между запросами не ждём.
    (global as { setTimeout: unknown }).setTimeout = (fn: () => void) => real(fn, 0);
    await bufferLocation(...many(25));
    await flushPendingLocations();
    expect(single).toHaveBeenCalledTimes(20);
    expect(single.mock.calls[3]).toEqual([pt(3).lat, 69.24, 10, undefined, pt(3).recordedAt, undefined]);
    expect(await stored()).toHaveLength(5);
    // Сервер обновился — следующий проход снова начинает с пачки.
    batch.mockReset().mockResolvedValue(undefined);
    await flushPendingLocations();
    global.setTimeout = real;
    expect(batch).toHaveBeenCalledTimes(1);
    expect(single).toHaveBeenCalledTimes(20);
    expect(await stored()).toEqual([]);
  });
});

describe("общий телефон", () => {
  it("вошёл сменщик — остаток чужих точек под его именем не уходит", async () => {
    await bufferLocation(...many(250));
    batch.mockImplementation(async () => { await signIn(8); });
    await flushPendingLocations();
    expect(batch).toHaveBeenCalledTimes(1);
    expect(await stored()).toHaveLength(50);
    expect(await waitingPoints()).toBe(0);
  });

  it("ничьи точки прежней версии достаются вошедшему, без него — удаляются", async () => {
    await AsyncStorage.setItem("pending_locations", JSON.stringify([pt(1)]));
    await settleUnownedPoints();
    expect((await onDisk())[0].ownerId).toBe(7);
    await AsyncStorage.setItem("pending_locations", JSON.stringify([pt(1), pt(2, { ownerId: 7 })]));
    await AsyncStorage.removeItem("gps_owner");
    await settleUnownedPoints();
    expect(await stored()).toEqual([pt(2).lat]);
  });
});

describe("память телефона заполнена", () => {
  const setItem = AsyncStorage.setItem;
  const full = () => { AsyncStorage.setItem = jest.fn().mockRejectedValue(new Error("SQLITE_FULL")); };
  afterEach(() => { AsyncStorage.setItem = setItem; });

  it("записать некуда — точка уходит прямо в сеть", async () => {
    full();
    expect(await sendPoints(pt(1))).toEqual({ state: "sent" });
    batch.mockRejectedValue(new Error("Network Error"));
    expect((await sendPoints(pt(2))).state).toBe("kept");
  });

  it("принятое не убирается с диска — та же порция не шлётся без конца", async () => {
    await bufferLocation(pt(1));
    full();
    await flushPendingLocations();
    expect(batch).toHaveBeenCalledTimes(1);
  });
});

describe("судьба своей точки", () => {
  it("ушла, ждёт или не принята — тому, кто нажал кнопку", async () => {
    expect(await sendPoints(pt(1))).toEqual({ state: "sent" });
    const off = new Error("Network Error");
    batch.mockRejectedValue(off);
    expect(await sendPoints(pt(2))).toEqual({ state: "kept", problem: off });
    const no = refusal(400);
    batch.mockReset().mockImplementation(async (points: PendingPoint[]) => { if (points.some(p => p.lat === pt(3).lat)) throw no; });
    expect(await sendPoints(pt(3))).toEqual({ state: "refused", problem: no });
    // Та, что ждала, ушла своим чередом.
    expect(await stored()).toEqual([]);
  });

  it("последняя точка помнится и без связи, но только своя", async () => {
    batch.mockRejectedValue(new Error("Network Error"));
    await sendPoints(pt(3));
    expect(await lastPointAt()).toBe(T0 + 3 * 60_000);
    await signIn(8);
    expect(await lastPointAt()).toBeNull();
  });
});

describe("что из снятого идёт на карту", () => {
  const second = (n: number, metres: number, accuracy = 10): PendingPoint => ({ lat: 41 + (metres * 0.000009), lng: 69.24, accuracy, recordedAt: new Date(T0 + n * 1000).toISOString() });
  /** Как в жизни: система отдаёт точки по одной, каждая отобранная уходит. */
  const live = async (points: PendingPoint[]) => {
    const kept: PendingPoint[] = [];
    for (const p of points) for (const k of await keepWorthy(7, [p])) { kept.push(k); await sendPoints(k); }
    return kept;
  };

  it("за рулём — не чаще раза в две минуты, сколько бы их ни сняли", async () => {
    // iPhone: точка каждые пятьдесят метров — двести за четверть часа.
    const drive = Array.from({ length: 200 }, (_, i) => second(i * 4.5, i * 50));
    expect((await live(drive)).length).toBeLessThanOrEqual(9);
    // И той же пачкой, накопленной системой.
    await AsyncStorage.removeItem("gps_last_point");
    expect((await keepWorthy(7, drive)).length).toBeLessThanOrEqual(9);
  });

  it("стоящий — раз в десять минут, дрожание по вышкам не считается дорогой", async () => {
    const still = Array.from({ length: 31 }, (_, i) => second(i * 120, i % 2 ? 300 : 0, 800));
    expect(await live(still)).toHaveLength(7);
  });

  it("место наконец известно точно — эта точка нужна сразу", async () => {
    const kept = await live([second(0, 0, 900), second(120, 20, 15), second(240, 25, 15)]);
    expect(kept.map(p => p.accuracy)).toEqual([900, 15]);
  });

  it("часы телефона перевели назад — человек не пропадает с карты", async () => {
    expect(await live([second(3600, 0), second(0, 500), second(130, 900)])).toHaveLength(3);
  });
});
