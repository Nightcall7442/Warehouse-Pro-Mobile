/**
 * Код запустил телефон — место снимается раз в две минуты, а не каждые две секунды.
 *
 * Закрыв приложение, Android поднимает его снова сам, и съёмку с ним поднимает
 * библиотека — по сохранённому. Промежуток она оттуда не читает, и спутники работали
 * без перерыва, пока приложение не откроют: на Android 14 и 16 — двадцать пять точек в
 * минуту вместо одной за две.
 *
 * Нарочные поломки: не просить снова — падают первые два; просить каждый раз — первый;
 * просить с уведомлением — первый же (закрытому приложению с ним отказывают); просить
 * поверх открытого приложения — «убрали в карман», «спросило разрешения» и «ещё
 * поднимается»: такой запрос снимает службу; не смотреть, включено ли слежение, —
 * «выключили»; не поймать отказ — «Всегда»; просить и на iPhone — последний.
 */
jest.mock("../lib/visit-ping", () => ({ sendVisitPing: jest.fn(async () => {}) }));
jest.mock("../api", () => ({ saveLocation: jest.fn(async () => {}), saveLocations: jest.fn(async () => {}) }));
jest.mock("../storage", () => ({ SecureStore: { getItemAsync: jest.fn(async () => null) } }));

type Task = (body: { data: unknown; error: unknown }) => Promise<void>;
interface Asked { timeInterval: number; accuracy: number; foregroundService?: object }

const NOW = Date.parse("2026-12-24T05:00:00Z");
const TRACK = "background-location-task";

let shown: jest.SpyInstance;
const pocket = () => { shown.mockReturnValue("hidden"); };

/** Код, запущенный заново телефоном: окна нет. */
async function run({ os = "android", on = true } = {}) {
  pocket();
  let track!: typeof import("../backgroundLocation");
  let place!: Record<"startLocationUpdatesAsync" | "getForegroundPermissionsAsync", jest.Mock>;
  let tasks!: Record<"defineTask" | "isTaskRegisteredAsync", jest.Mock>;
  let api!: Record<"saveLocations", jest.Mock>;
  let phone!: Record<"setItem", (...args: string[]) => Promise<void>>;
  jest.isolateModules(() => {
    jest.replaceProperty(require("react-native").Platform, "OS", os);
    api = require("../api");
    phone = require("@react-native-async-storage/async-storage");
    place = require("expo-location");
    tasks = require("expo-task-manager");
    track = require("../backgroundLocation");
  });
  await phone.setItem("gps_owner", "7");
  await phone.setItem("gps_auto_track:7", "true");
  tasks.isTaskRegisteredAsync.mockImplementation(async (name: string) => on && name === TRACK);
  const quiet = async () => { for (let i = 0; i < 60; i++) await new Promise<void>(done => { process.nextTick(done); }); };
  const tell = async (name: string, data: unknown) => {
    void (tasks.defineTask.mock.calls.find(([n]: [string]) => n === name)![1] as Task)({ data, error: null });
    await quiet();
  };
  return {
    place, quiet,
    sent: () => api.saveLocations.mock.calls.length,
    asked: () => place.startLocationUpdatesAsync.mock.calls.map(([name, how]: [string, Asked]) => { expect(name).toBe(TRACK); return how; }),
    point: (minute: number) => tell(TRACK, { locations: [{ coords: { latitude: 41 + minute / 100, longitude: 69.2, accuracy: 10 }, timestamp: NOW + minute * 60_000 }] }),
    left: () => tell("wake-circle-task", { eventType: 2, region: { identifier: "circle-1", latitude: 41, longitude: 69.2, radius: 200, state: 2 } }),
    window: () => { shown.mockReturnValue("visible"); },
    /** Человек открыл приложение. */
    open: () => { shown.mockReturnValue("visible"); return track.keepTracking(7); },
  };
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "queueMicrotask"] });
  shown = jest.spyOn(document, "visibilityState", "get");
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

it("разбудила точка — просим о двух минутах, один раз и без уведомления", async () => {
  const app = await run();
  for (const minute of [0, 3, 6]) await app.point(minute);
  expect(app.asked()).toEqual([expect.objectContaining({ timeInterval: 120_000, distanceInterval: 0, accuracy: 4 })]);
  expect(app.asked()[0]).not.toHaveProperty("foregroundService");
  expect(app.sent()).toBe(3);
});

it("разбудил круг — то же самое", async () => {
  const app = await run();
  await app.left();
  expect(app.asked()).toEqual([expect.objectContaining({ timeInterval: 120_000 })]);
});

it("приложение открывали и убрали в карман — оно уже попросило обо всём", async () => {
  const app = await run();
  await app.open();
  pocket();
  await app.point(0);
  expect(app.asked()).toEqual([expect.objectContaining({ timeInterval: 120_000, foregroundService: expect.anything() })]);
});

it("открыли разбуженное — последним остаётся запрос со службой", async () => {
  const app = await run();
  await app.point(0);
  await app.open();
  expect(app.asked().map((how: Asked) => "foregroundService" in how)).toEqual([false, true]);
});

it("окно уже есть, а слежение ещё поднимается — точка не лезет вперёд", async () => {
  const app = await run();
  app.window();
  await app.point(0);
  expect(app.asked()).toEqual([]);
});

it("открытое спросило разрешения и ждёт ответа — и из кармана точка не лезет вперёд", async () => {
  const app = await run();
  let answer!: (given: unknown) => void;
  app.place.getForegroundPermissionsAsync.mockReturnValueOnce(new Promise(done => { answer = done; }));
  const opening = app.open();
  pocket();
  await app.point(0);
  expect(app.asked()).toEqual([]);
  answer({ status: "granted", granted: true });
  await opening;
  await app.quiet();
  expect(app.asked().map((how: Asked) => "foregroundService" in how)).toEqual([true]);
});

it("слежение выключили, а весть ещё шла — съёмку не поднимаем", async () => {
  const app = await run({ on: false });
  await app.point(0);
  expect(app.asked()).toEqual([]);
});

it("«Всегда» не разрешено, и просить нельзя — точка всё равно уходит", async () => {
  const app = await run();
  app.place.startLocationUpdatesAsync.mockRejectedValueOnce(new Error("Not authorized to use background location services"));
  await app.point(0);
  expect(app.sent()).toBe(1);
});

it("iPhone промежуток не теряет", async () => {
  const app = await run({ os: "ios" });
  await app.point(0);
  expect(app.asked()).toEqual([]);
});
