/**
 * Круг вокруг последней точки: вышел из него — телефон будит и закрытое приложение.
 *
 * Android закрывает приложение в кармане вместе со службой, которая держит съёмку.
 * Дальше место приходило несколько раз в час: человек объехал пять магазинов, а на
 * карте у руководителя стоит у первого.
 *
 * Нарочные поломки: не проводить круг — падает первый же; проводить его после
 * отправки — «без связи»; не ставить новый на место сработавшего — «место не нашлось»;
 * не удваивать — «расходятся»; не сверять, чей это круг, — «пока весть шла»; не
 * смотреть, включено ли слежение, — «выключили»; не услышать, что круги сняты, —
 * «геолокацию выключали»; спросить спутники, когда место известно, — «и так знает»;
 * закончить первую задачу — последний.
 */
jest.mock("../lib/visit-ping", () => ({ sendVisitPing: jest.fn(async () => {}) }));
jest.mock("../api", () => ({ saveLocation: jest.fn(async () => {}), saveLocations: jest.fn(async () => {}) }));
jest.mock("../storage", () => ({ SecureStore: { getItemAsync: jest.fn(async () => null) } }));

type Task = (body: { data: unknown; error: unknown }) => Promise<void>;
interface Region { identifier: string; latitude: number; longitude: number; radius: number; notifyOnEnter: boolean; notifyOnExit: boolean }

const T0 = Date.parse("2026-12-24T05:00:00Z");
const HOME = { latitude: 41.3, longitude: 69.24 };
/** Севернее дома на столько метров. */
const north = (metres: number) => ({ latitude: HOME.latitude + metres / 111_195, longitude: HOME.longitude });
const clockAt = (seconds: number) => jest.setSystemTime(T0 + seconds * 1000);

/** Код, запущенный заново, — как после того, что его закрыл телефон. */
async function run(os = "android") {
  let api!: Record<"saveLocations", jest.Mock>;
  let phone!: Record<"setItem" | "clear", (...args: string[]) => Promise<void>>;
  let place!: Record<"startGeofencingAsync" | "getCurrentPositionAsync" | "getLastKnownPositionAsync", jest.Mock>;
  let tasks!: Record<"defineTask" | "isTaskRegisteredAsync" | "unregisterTaskAsync", jest.Mock>;
  let track!: typeof import("../backgroundLocation");
  jest.isolateModules(() => {
    jest.replaceProperty(require("react-native").Platform, "OS", os);
    api = require("../api");
    phone = require("@react-native-async-storage/async-storage");
    place = require("expo-location");
    tasks = require("expo-task-manager");
    track = require("../backgroundLocation");
  });
  await phone.setItem("gps_owner", "7");
  const on = new Set(["background-location-task"]);
  tasks.isTaskRegisteredAsync.mockImplementation(async (name: string) => on.has(name));
  tasks.unregisterTaskAsync.mockImplementation(async (name: string) => { on.delete(name); });
  place.startGeofencingAsync.mockImplementation(async (name: string) => { on.add(name); });
  /** Место, которое телефон знает и так: снято столько секунд назад. */
  let known: { coords: object; timestamp: number } | null = null;
  place.getLastKnownPositionAsync.mockImplementation(async ({ maxAge }: { maxAge: number }) => (known && Date.now() - known.timestamp <= maxAge ? known : null));
  const task = (name: string) => tasks.defineTask.mock.calls.find(([n]: [string]) => n === name)![1] as Task;
  // Первую задачу код не заканчивает (lib/keep-listening): ждать её нельзя, ждём, пока утихнет.
  const settle = async (name: string, data: unknown, error: unknown = null) => {
    let ended = false;
    void task(name)({ data, error }).then(() => { ended = true; });
    for (let i = 0; i < 60; i++) await new Promise<void>(done => { process.nextTick(done); });
    return ended;
  };
  const drawn = () => place.startGeofencingAsync.mock.calls.map(([, [region]]: [string, Region[]]) => region);
  return {
    api, phone, place, on, track, drawn,
    circle: () => drawn().at(-1)!,
    sent: () => api.saveLocations.mock.calls.flatMap(([points]: [{ lat: number }[]]) => points),
    point: (metres: number, accuracy = 10) => settle("background-location-task", { locations: [{ coords: { ...north(metres), accuracy }, timestamp: Date.now() }] }),
    /** Телефон вышел из круга и стоит вот здесь; null — места не нашлось. */
    exit: (from: Region, metres: number | null, eventType = 2) => {
      if (metres === null) place.getCurrentPositionAsync.mockRejectedValue(new Error("Current location is unavailable"));
      else place.getCurrentPositionAsync.mockResolvedValue({ coords: { ...north(metres), accuracy: 10 }, timestamp: Date.now() });
      return settle("wake-circle-task", { eventType, region: { ...from, state: 2 } });
    },
    knows: (metres: number, secondsAgo: number) => { known = { coords: { ...north(metres), accuracy: 40 }, timestamp: Date.now() - secondsAgo * 1000 }; },
    fail: () => settle("wake-circle-task", {}, { message: "Geofencing not available." }),
  };
}

beforeEach(() => { jest.useFakeTimers({ now: T0, doNotFake: ["nextTick", "queueMicrotask"] }); });
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

describe("круг едет за человеком", () => {
  it("первая точка — и круг вокруг неё; рядом стоит на месте, ушёл — переезжает", async () => {
    const app = await run();
    await app.point(0);
    expect(app.circle()).toMatchObject({ ...HOME, radius: 200, notifyOnEnter: false, notifyOnExit: true });
    clockAt(120);
    await app.point(60);
    expect(app.drawn()).toHaveLength(1);
    clockAt(240);
    await app.point(300);
    expect(app.drawn()).toHaveLength(2);
    expect(app.circle()).toMatchObject({ ...north(300), radius: 200 });
  });

  it("без связи отправка ждёт, а круг уже стоит: закрыть приложение могут и в эти секунды", async () => {
    const app = await run();
    app.api.saveLocations.mockImplementation(() => new Promise(() => {}));
    await app.point(0);
    expect(app.api.saveLocations).toHaveBeenCalledTimes(1);
    expect(app.place.startGeofencingAsync.mock.invocationCallOrder[0]).toBeLessThan(app.api.saveLocations.mock.invocationCallOrder[0]);
  });

  it("приблизительная точка — район, а не место: круга вокруг неё нет", async () => {
    const app = await run();
    await app.point(0, 1500);
    expect(app.drawn()).toHaveLength(0);
  });

  it("«Всегда» не разрешено — точки идут как раньше; разрешили — круг проведёт следующая", async () => {
    const app = await run();
    app.place.startGeofencingAsync.mockRejectedValueOnce(new Error("Not authorized to use background location services"));
    await app.point(0);
    expect(app.sent()).toHaveLength(1);
    clockAt(120);
    await app.point(60);
    expect(app.sent()).toHaveLength(2);
    expect(app.drawn()).toHaveLength(2);
  });

  it("iPhone программу в кармане сам не закрывает: круг ему не нужен", async () => {
    const app = await run("ios");
    await app.point(0);
    expect(app.sent()).toHaveLength(1);
    expect(app.drawn()).toHaveLength(0);
  });
});

describe("вышел из круга, а приложение закрыто", () => {
  /** Прежний код провёл круг, и телефон его закрыл. */
  const before = async () => { const app = await run(); await app.point(0); return app.circle(); };

  it("точка снята и отправлена, круг — уже вокруг неё, и так до самого магазина", async () => {
    let circle = await before();
    for (const [min, metres] of [[4, 900], [8, 2500], [12, 4000]]) {
      clockAt(min * 60);
      const app = await run();
      await app.exit(circle, metres);
      expect(app.sent()).toHaveLength(1);
      expect(app.sent()[0].lat).toBeCloseTo(north(metres).latitude, 6);
      circle = app.circle();
      expect(circle).toMatchObject({ ...north(metres), radius: 200 });
      // С одним именем на всех весть о сработавшем библиотека выдала бы за выход из нового.
      expect(new Set(app.drawn().map(region => region.identifier)).size).toBe(app.drawn().length);
    }
  });

  it("телефон и так знает, где он, — спутники не спрашивает, а время точки её собственное", async () => {
    const circle = await before();
    clockAt(300);
    const app = await run();
    app.knows(900, 20);
    await app.exit(circle, 950);
    expect(app.place.getCurrentPositionAsync).not.toHaveBeenCalled();
    expect(app.sent()).toEqual([expect.objectContaining({ lat: north(900).latitude, recordedAt: new Date(T0 + 280_000).toISOString() })]);
    expect(app.circle()).toMatchObject({ ...north(900), radius: 200 });
  });

  it("знает, но место двухминутной давности — спрашивает нынешнее; не нашлось — сойдёт и оно", async () => {
    const circle = await before();
    clockAt(300);
    const app = await run();
    app.knows(500, 120);
    await app.exit(circle, 900);
    expect(app.sent().at(-1)!.lat).toBeCloseTo(north(900).latitude, 6);
    clockAt(600);
    app.knows(2000, 120);
    await app.exit(app.circle(), null);
    expect(app.sent().at(-1)!.lat).toBeCloseTo(north(2000).latitude, 6);
  });

  it("место не нашлось — на месте сработавшего круга стоит вдвое больший", async () => {
    const circle = await before();
    clockAt(300);
    const app = await run();
    await app.exit(circle, null);
    expect(app.sent()).toHaveLength(0);
    expect(app.circle()).toMatchObject({ ...HOME, radius: 400 });
    // Вышел и из него: место на этот раз есть.
    clockAt(600);
    await app.exit(app.circle(), 1200);
    expect(app.sent()).toHaveLength(1);
  });

  it("спутники и вышки связи расходятся на километр — круг растёт, а телефон место не ищет", async () => {
    const circle = await before();
    clockAt(300);
    const app = await run();
    await app.exit(circle, 900);
    app.place.getCurrentPositionAsync.mockClear();
    // Для вышек телефон всё ещё снаружи, и каждый новый круг срабатывает сразу.
    for (const radius of [400, 800, 1600]) {
      jest.advanceTimersByTime(3000);
      await app.exit(app.circle(), 900);
      expect(app.circle()).toMatchObject({ ...north(900), radius });
    }
    expect(app.place.getCurrentPositionAsync).not.toHaveBeenCalled();
    // Уехал по-настоящему: с последней точки прошло две минуты — место снова нужно.
    clockAt(300 + 130);
    await app.exit(app.circle(), 3000);
    expect(app.sent()).toHaveLength(2);
    expect(app.circle()).toMatchObject({ ...north(3000), radius: 200 });
  });

  it("часы телефона перевели назад — следующий выход всё равно даёт точку", async () => {
    const circle = await before();
    clockAt(300);
    const app = await run();
    await app.exit(circle, 900);
    clockAt(300 - 3600);
    await app.exit(app.circle(), 2500);
    expect(app.sent()).toHaveLength(2);
  });
});

describe("лишнего не делает", () => {
  it("пока весть шла, точка провела новый круг — прежний уже никому не нужен", async () => {
    const app = await run();
    await app.point(0);
    const old = app.circle();
    clockAt(120);
    await app.point(1200);
    await app.exit(old, 1200);
    expect(app.drawn()).toHaveLength(2);
    expect(app.place.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it("вход в круг — не выход", async () => {
    const app = await run();
    await app.point(0);
    clockAt(300);
    await app.exit(app.circle(), 0, 1);
    expect(app.drawn()).toHaveLength(1);
    expect(app.sent()).toHaveLength(1);
  });

  it("геолокацию выключали, и круги сняты — новый проведёт следующая же точка, а не через сто метров", async () => {
    const app = await run();
    await app.point(0);
    await app.fail();
    expect(app.drawn()).toHaveLength(1);
    clockAt(120);
    await app.point(10);
    expect(app.drawn()).toHaveLength(2);
  });

  it("слежение выключили — круг снят; а остался бы — места не спросит и снимет сам", async () => {
    const app = await run();
    await app.point(0);
    const circle = app.circle();
    app.on.delete("background-location-task");
    await app.exit(circle, 900);
    expect(app.place.getCurrentPositionAsync).not.toHaveBeenCalled();
    expect([...app.on]).toEqual([]);

    app.on.add("background-location-task");
    await app.point(0);
    expect(app.on.has("wake-circle-task")).toBe(true);
    await app.track.stopBackgroundTracking();
    expect(app.on.has("wake-circle-task")).toBe(false);
  });
});

it("код разбудил круг, а не точка — первую задачу он не заканчивает и тут", async () => {
  const first = await run();
  await first.point(0);
  clockAt(300);
  const app = await run();
  expect(await app.exit(first.circle(), 900)).toBe(false);
  expect(await app.point(900)).toBe(true);
});
