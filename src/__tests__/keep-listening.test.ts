/**
 * Код, поднятый точкой, первую свою задачу не заканчивает.
 *
 * Закончи её — и expo-task-manager через две секунды забудет, кому отдавать
 * следующие точки. Открыли приложение за это время — слежение молчит, пока Android
 * не закроет приложение снова (github.com/expo/expo/issues/50060). Обычному запуску
 * это не нужно: часы приложения с такой задачей идут и в кармане.
 *
 * Нарочные поломки: заканчивать всегда — падают первые два; спрашивать об окне в
 * конце задачи, а не при запуске, — «открыли, пока точка уходила»; забыть про
 * ранний выход из задачи — «даже если отправлять нечего»; держать каждую — «следующие».
 */
jest.mock("../lib/visit-ping", () => ({ sendVisitPing: jest.fn(async () => {}) }));
jest.mock("../api", () => ({ saveLocation: jest.fn(async () => {}), saveLocations: jest.fn(async () => {}) }));
jest.mock("../storage", () => ({ SecureStore: { getItemAsync: jest.fn(async () => null) } }));

type Task = (body: { data: unknown; error: unknown }) => Promise<void>;
type Ask = (answer: (now: { app_state: string }) => void) => void;

const BORN = Date.parse("2026-12-24T05:00:00Z");
const ticks = async () => { for (let i = 0; i < 40; i++) await new Promise<void>(done => { process.nextTick(done); }); };
const point = (min: number) => ({ data: { locations: [{ coords: { latitude: 41 + min / 100, longitude: 69.2, accuracy: 10 }, timestamp: BORN + min * 60_000 }] }, error: null });

/** Код, запущенный заново. Окно — каким его видит телефон; null — телефон не отвечает вовсе. */
async function run(window: "active" | "background" | null, os = "android") {
  let now = window;
  const asked = jest.fn<void, Parameters<Ask>>(answer => { const app_state = now!; process.nextTick(() => { answer({ app_state }); }); });
  let task: Task | undefined;
  let api: Record<"saveLocations", jest.Mock> | undefined;
  let phone: Record<"setItem" | "clear", (...args: string[]) => Promise<void>> | undefined;
  jest.isolateModules(() => {
    const rn = require("react-native");
    jest.replaceProperty(rn.Platform, "OS", os);
    // В браузерной подмене react-native родных модулей нет вовсе.
    rn.TurboModuleRegistry = { get: (name: string) => (name === "AppState" && now ? { getCurrentAppState: asked } : null) };
    api = require("../api");
    phone = require("@react-native-async-storage/async-storage");
    require("../backgroundLocation");
    task = require("expo-task-manager").defineTask.mock.calls.at(-1)[1];
  });
  await phone!.setItem("gps_owner", "7");
  // Телефон отвечает сразу, а первая точка приходит через секунду после запуска кода.
  await ticks();
  return {
    api: api!,
    phone: phone!,
    asked,
    open: () => { now = "active"; },
    /** Отдать точку; закончилась ли задача — видно, когда всё утихнет. */
    give: (body: Parameters<Task>[0]) => { let ended = false; void task!(body).then(() => { ended = true; }); return async () => { await ticks(); return ended; }; },
  };
}

beforeEach(() => { jest.useFakeTimers({ now: BORN, doNotFake: ["nextTick", "queueMicrotask"] }); });
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

it("подняла точка: первая задача не кончается, следующие кончаются, точки уходят все", async () => {
  const code = await run("background");
  expect(await code.give(point(0))()).toBe(false);
  expect(await code.give(point(3))()).toBe(true);
  expect(await code.give(point(6))()).toBe(true);
  expect(code.api.saveLocations).toHaveBeenCalledTimes(3);
});

it("открыли, пока точка уходила, — всё равно: важно, было ли окно при запуске", async () => {
  const code = await run("background");
  let answer = () => {};
  code.api.saveLocations.mockImplementationOnce(() => new Promise<void>(done => { answer = done; }));
  const ended = code.give(point(0));
  expect(await ended()).toBe(false);
  expect(code.api.saveLocations).toHaveBeenCalledTimes(1);
  code.open();
  answer();
  expect(await ended()).toBe(false);
});

it("даже если отправлять нечего: задача с ошибкой, без точек, никто не вошёл", async () => {
  for (const body of [{ data: null, error: { message: "нет места" } }, { data: { locations: [] }, error: null }]) expect(await (await run("background")).give(body)()).toBe(false);
  const code = await run("background");
  await code.phone.clear();
  expect(await code.give(point(0))()).toBe(false);
  expect(code.api.saveLocations).not.toHaveBeenCalled();
});

it("запустил человек, iPhone или телефон не ответил — все задачи кончаются", async () => {
  expect(await (await run("active")).give(point(0))()).toBe(true);
  expect(await (await run(null)).give(point(0))()).toBe(true);
  const iphone = await run("background", "ios");
  expect(await iphone.give(point(0))()).toBe(true);
  expect(iphone.asked).not.toHaveBeenCalled();
});
