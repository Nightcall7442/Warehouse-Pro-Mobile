/**
 * Первую свою задачу код не заканчивает.
 *
 * Закончи её — и expo-task-manager через две секунды забудет, кому отдавать
 * следующие точки. Открыли приложение за это время — слежение молчит, пока Android
 * не закроет приложение снова (github.com/expo/expo/issues/50060). Раньше код сперва
 * спрашивал телефон, открыто ли окно: открыли в ту же секунду — и было «открыто»,
 * задача кончалась, и слежение молчало всё равно.
 *
 * Нарочные поломки: заканчивать всегда — падают первые два; забыть про ранний
 * выход из задачи — «даже если отправлять нечего»; держать каждую — «следующие»;
 * держать и на iPhone — последний.
 */
jest.mock("../lib/visit-ping", () => ({ sendVisitPing: jest.fn(async () => {}) }));
jest.mock("../api", () => ({ saveLocation: jest.fn(async () => {}), saveLocations: jest.fn(async () => {}) }));
jest.mock("../storage", () => ({ SecureStore: { getItemAsync: jest.fn(async () => null) } }));

type Task = (body: { data: unknown; error: unknown }) => Promise<void>;

const BORN = Date.parse("2026-12-24T05:00:00Z");
const ticks = async () => { for (let i = 0; i < 40; i++) await new Promise<void>(done => { process.nextTick(done); }); };
const point = (min: number) => ({ data: { locations: [{ coords: { latitude: 41 + min / 100, longitude: 69.2, accuracy: 10 }, timestamp: BORN + min * 60_000 }] }, error: null });

/** Код, запущенный заново: точкой или человеком — ему не видно. */
async function run(os = "android") {
  let task: Task | undefined;
  let api: Record<"saveLocations", jest.Mock> | undefined;
  let phone: Record<"setItem" | "clear", (...args: string[]) => Promise<void>> | undefined;
  jest.isolateModules(() => {
    jest.replaceProperty(require("react-native").Platform, "OS", os);
    api = require("../api");
    phone = require("@react-native-async-storage/async-storage");
    require("../backgroundLocation");
    task = require("expo-task-manager").defineTask.mock.calls.find(([name]: [string]) => name === "background-location-task")[1];
  });
  await phone!.setItem("gps_owner", "7");
  return {
    api: api!,
    phone: phone!,
    /** Отдать точку: закончилась ли задача, когда всё утихло. */
    ends: async (body: Parameters<Task>[0]) => { let ended = false; void task!(body).then(() => { ended = true; }); await ticks(); return ended; },
  };
}

beforeEach(() => { jest.useFakeTimers({ now: BORN, doNotFake: ["nextTick", "queueMicrotask"] }); });
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

it("первая задача не кончается, следующие кончаются, точки уходят все", async () => {
  const code = await run();
  expect(await code.ends(point(0))).toBe(false);
  expect(await code.ends(point(3))).toBe(true);
  expect(await code.ends(point(6))).toBe(true);
  expect(code.api.saveLocations).toHaveBeenCalledTimes(3);
});

it("код запущен снова — снова держит первую: прежняя пропала вместе с ним", async () => {
  await (await run()).ends(point(0));
  const again = await run();
  expect(await again.ends(point(3))).toBe(false);
  expect(await again.ends(point(6))).toBe(true);
});

it("даже если отправлять нечего: задача с ошибкой, без точек, никто не вошёл", async () => {
  for (const body of [{ data: null, error: { message: "нет места" } }, { data: { locations: [] }, error: null }]) expect(await (await run()).ends(body)).toBe(false);
  const code = await run();
  await code.phone.clear();
  expect(await code.ends(point(0))).toBe(false);
  expect(code.api.saveLocations).not.toHaveBeenCalled();
});

it("iPhone никого не забывает: у него кончаются все", async () => {
  expect(await (await run("ios")).ends(point(0))).toBe(true);
});
