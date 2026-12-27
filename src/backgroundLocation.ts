import * as TaskManager from "expo-task-manager";
import * as Location from "expo-location";
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { batteryPercent } from "./lib/battery";
import { discoverGoogleless, isRough, knownGoogleless } from "./lib/fix";
import { keepListening } from "./lib/keep-listening";
import { pointNow } from "./lib/point-now";
import { markRunning, readGap } from "./lib/track-gap";
import { flushPendingLocations, keepWorthy, sendPoints, sessionOwner, type PendingPoint } from "./lib/track-points";
import { sendAll } from "./lib/send-all";
import { sendVisitPing } from "./lib/visit-ping";
import { CIRCLE, circleAround, circleLost, dropCircle, leftCircle } from "./lib/wake-circle";
import { wakeSession } from "./store/auth";
import { useTrackStore, type TrackStatus, type TrackTrouble } from "./store/tracking";
import { tt } from "./i18n";

export { bufferLocation, flushPendingLocations, settleUnownedPoints } from "./lib/track-points";

const TASK = "background-location-task";

/*
  Система отдаёт точку, которую уже сняла, — запрашивать её заново нельзя: под
  крышей склада второй запрос обычно не дожидается ответа. После провала связи
  приходит сразу вся пачка, поэтому берутся все точки, а не последняя.
*/
async function take({ data, error }: TaskManager.TaskManagerTaskBody): Promise<void> {
  if (error) {
    if (__DEV__) console.error("Background location task error:", error);
    return;
  }
  const locations = (data as { locations?: Location.LocationObject[] } | null)?.locations ?? [];
  if (locations.length > 0) heardAt = Date.now();
  // Никто не вошёл — точка ничья: отдать её потом можно только под чужим именем.
  const ownerId = await sessionOwner();
  if (locations.length === 0 || ownerId == null) return;

  const batteryLevel = await batteryPercent();
  await arrive(ownerId, locations
    // Отрицательная точность — «место неизвестно» на языке iPhone, а не «точнее некуда».
    .filter(l => (l.coords.accuracy ?? 0) >= 0)
    .map(l => ({
      lat: l.coords.latitude,
      lng: l.coords.longitude,
      accuracy: l.coords.accuracy ?? 999,
      batteryLevel,
      // Время самой точки, а не «сейчас»: система отдаёт накопленное с задержкой.
      recordedAt: new Date(l.timestamp).toISOString(),
      mocked: l.mocked === true,
      ownerId,
    })));
}

/** Снятое — на карту: лишнее отсеять, остальное отправить. */
async function arrive(ownerId: number, points: PendingPoint[]): Promise<void> {
  // Раньше отправки: без связи она ждёт, а закрыть приложение телефон может и в эти секунды.
  await circleAround(points);
  const kept = await keepWorthy(ownerId, points);
  // И без новых точек: накопленное ждёт связи, а она могла вернуться у стоящего.
  const reached = kept.length > 0 ? (await sendPoints(...kept)).state !== "kept" : (await flushPendingLocations()) === null;
  // Связь есть — следом уходят заказы и отметки: у свёрнутого приложения часы
  // стоят, и сделанное в подвале ждало бы, пока телефон не достанут из кармана.
  if (reached) { await wakeSession(); await sendAll(); }
}

/** Когда служба в последний раз отдала место. Дольше двух с половиной минут она молчит, только если её закрыли. */
let heardAt = 0;
const SILENT_MS = 150_000;
/** Дольше столько место не ищут: телефон усыпил приложение посреди поиска. */
const ASLEEP_MS = 60_000;

/** Телефон вышел из круга (lib/wake-circle). */
async function leave({ data, error }: TaskManager.TaskManagerTaskBody): Promise<void> {
  if (error) return circleLost();
  // Слежение выключили, а круг остался: за тем, кто не просит, следить нельзя.
  if (!(await TaskManager.isTaskRegisteredAsync(TASK))) return dropCircle();
  const ownerId = await sessionOwner();
  if (!(await leftCircle(data)) || ownerId == null) return;
  // Служба жива и говорит сама: её точка вот-вот придёт, и она точнее.
  if (startedAt && Math.abs(Date.now() - heardAt) < SILENT_MS) return;

  const look = () => pointNow({ ask: false, waitMs: 20_000, known: true });
  const asked = Date.now();
  const points = [await look()];
  // Проснулись только со следующим выходом: ответ — о том, где человек был, а не где он сейчас.
  if (Math.abs(Date.now() - asked) > ASLEEP_MS) points.push(await look());
  // Пока искали, слежение могли и выключить.
  if (!(await TaskManager.isTaskRegisteredAsync(TASK))) return dropCircle();
  await arrive(ownerId, points.flatMap(p => (typeof p === "string" ? [] : [{ ...p, ownerId }])));
}

const listening = (work: (body: TaskManager.TaskManagerTaskBody) => Promise<void>) => async (body: TaskManager.TaskManagerTaskBody): Promise<void> => {
  void keepPace();
  try { await work(body); } finally { await keepListening(); }
};
TaskManager.defineTask(TASK, listening(take));
TaskManager.defineTask(CIRCLE, listening(leave));

/** Как часто и насколько точно снимать. */
const pace = (): Location.LocationTaskOptions => ({
  /*
    Android в сберегающем режиме спутники почти не включает, место — по вышкам и
    Wi-Fi: в городе это десятки метров, на трассе и в кишлаке — километр. Точку
    хуже двухсот метров сервер не берёт ни на карту, ни в проверку визита, и след
    пропадал как раз там, где ездят. Спутники раз в две минуты — это не приёмник,
    включённый весь день. iPhone при сотне метров зовёт их сам, когда вышек мало.
  */
  accuracy: Platform.OS === "android" ? Location.Accuracy.High : Location.Accuracy.Balanced,
  // Android: и у стоящего раз в две минуты, лишнее отсеет keepWorthy. iPhone
  // без порога снимал бы точку каждую секунду.
  distanceInterval: Platform.OS === "android" ? 0 : 50,
  timeInterval: 120_000,
  // Android и так снимает раз в две минуты: с тем же порогом точка ждала бы
  // следующую, и на карте человек отставал бы на четыре минуты.
  deferredUpdatesInterval: Platform.OS === "android" ? 60_000 : 120_000,
  showsBackgroundLocationIndicator: true,
  // iPhone сам останавливает съёмку у стоящего агента и не возобновляет, пока
  // приложение не откроют.
  pausesUpdatesAutomatically: false,
  activityType: Location.ActivityType.OtherNavigation,
});
const options = (): Location.LocationTaskOptions => ({
  ...pace(),
  foregroundService: {
    notificationTitle: "Warehouse Pro",
    notificationBody: tt("Слежение включено — маршрут видит руководитель", "Kuzatuv yoqilgan — yo'lingizni rahbar ko'radi"),
    notificationColor: "#c9a227",
  },
});

/** Система следить отказалась — точка раз в пять минут, пока приложение открыто: иначе следа не было бы совсем. */
const SPARE_MS = 5 * 60_000;
let spare: ReturnType<typeof setInterval> | undefined;
/** Геолокация выключена в самом телефоне: включат шторкой, не выходя из приложения, — и никто об этом не скажет. */
const RETRY_MS = 60_000;
let retry: ReturnType<typeof setTimeout> | undefined;
/** Перезапускать съёмку чаще незачем: в приложение возвращаются сотню раз за день, и каждый раз телефон искал бы место заново. */
const FRESH_MS = 10 * 60_000;
let startedAt = 0;

/*
  Включить, выключить, вернуться в приложение, выйти — всё по очереди. Окно
  «разрешить?» само гасит и будит приложение, и второй запуск начинался бы
  поверх первого, пока человек ещё читает вопрос.
*/
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  const next = turn.then(fn, fn);
  turn = next.catch(() => undefined);
  return next;
}

/**
 * Код запустил телефон, а не человек: съёмку библиотека подняла сама, но промежуток
 * потеряла (сохранённое целое она ждёт длинным, а читает коротким — LocationArguments.kt).
 * Место снималось каждые две секунды вместо двух минут, пока приложение не откроют, и
 * садилась батарея. Просим о своём снова, один раз на запуск.
 *
 * Без уведомления: с ним закрытому приложению откажут. Поэтому же открытое не трогаем:
 * там обо всём просит start(), а такой запрос поверх него снял бы службу.
 */
let paced = Platform.OS !== "android";
async function keepPace(): Promise<void> {
  if (paced) return;
  paced = true;
  await inTurn(async () => {
    if (startedAt || AppState.currentState === "active" || !(await TaskManager.isTaskRegisteredAsync(TASK))) return;
    await Location.startLocationUpdatesAsync(TASK, pace());
  }).catch(e => {
    // «Всегда» не разрешено — и просить без уведомления нельзя.
    if (__DEV__) console.log("Failed to keep the tracking pace:", e);
  });
}

async function start(ask: boolean): Promise<TrackStatus> {
  let always = false;
  const no = (trouble: TrackTrouble): TrackStatus => ({ on: false, always, trouble });
  try {
    let allowed = await Location.getForegroundPermissionsAsync();
    // Разрешено примерное место — система предложит сменить его на точное.
    if (ask && (allowed.status !== "granted" || isRough(allowed))) allowed = await Location.requestForegroundPermissionsAsync();
    if (allowed.status !== "granted") return no("permission");
    // Отказ от «Всегда» — не отказ от слежения: с уведомлением в шторке система
    // отдаёт точки и так, пока приложение не закрыли совсем.
    let everywhere = await Location.getBackgroundPermissionsAsync();
    if (ask && everywhere.status !== "granted") everywhere = await Location.requestBackgroundPermissionsAsync();
    always = everywhere.status === "granted";
    if (!(await Location.hasServicesEnabledAsync())) return no("service");
    // Без служб Google фоновая съёмка включается и не отдаёт ни точки.
    if (knownGoogleless()) return no("google");
    /*
      Заново, даже если задача числится: уведомление и съёмку система поднимает
      только этим вызовом из открытого приложения. После перезагрузки телефона
      или обновления программы задача числилась, а точек не было.
    */
    if (Date.now() - startedAt >= FRESH_MS) {
      await Location.startLocationUpdatesAsync(TASK, options());
      startedAt = Date.now();
    }
    return { on: true, always, trouble: isRough(allowed) ? "rough" : null };
  } catch (e) {
    const expoGo = `${(e as { code?: string } | null)?.code ?? ""} ${String(e)}`.includes("ERR_LOCATION_INFO_PLIST");
    if (__DEV__ && !expoGo) console.warn("Failed to start background tracking:", e);
    return no(expoGo ? "expo_go" : "failed");
  }
}

async function halt(): Promise<void> {
  await markRunning(false);
  clearInterval(spare);
  clearTimeout(retry);
  startedAt = 0;
  useTrackStore.setState({ status: null });
  try {
    if (await TaskManager.isTaskRegisteredAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
  } catch (e) {
    if (__DEV__) console.log("Failed to stop background tracking:", e);
  }
  await dropCircle();
}

async function run(userId: number, ask: boolean): Promise<void> {
  const status = await start(ask);
  // Вышли или передумали, пока запускалось: следить за тем, кто не просит, нельзя.
  if (useTrackStore.getState().wants !== true || (await sessionOwner()) !== userId) return halt();
  if (status.on) { clearInterval(spare); clearTimeout(retry); await markRunning(true); } else await halt();
  useTrackStore.setState({ status });
  // Не под замком очереди: место служба ищет секунды, а выключить можно и раньше.
  if (status.on) void discoverGoogleless().then(none => { if (none) void keepTracking(userId); });
  if (status.trouble === "service") retry = setTimeout(() => { void keepTracking(userId); }, RETRY_MS);
  if (status.trouble === "expo_go" || status.trouble === "google" || status.trouble === "failed") spare = setInterval(() => { void sendVisitPing(); }, SPARE_MS);
}

/** Перестать следить: человек уходит. Согласие остаётся за ним — он войдёт снова, и слежение продолжится. */
export function stopBackgroundTracking(): Promise<void> {
  useTrackStore.setState({ wants: null, gap: null });
  return inTurn(halt);
}

/* ── Кто просил следить ──────────────────────────────────────────────────── */

/** Прежняя версия хранила согласие одно на телефон и стирала его при каждом выходе — значит, оно вошедшего. */
const OLD_WANTS_KEY = "gps_auto_track";
const wantsKey = (userId: number) => `gps_auto_track:${userId}`;

/**
 * Включал ли этот человек слежение.
 *
 * Согласие — его, а не телефона: сменщику оно не достаётся, а сам человек,
 * войдя снова, не остаётся без следа. Раньше любой повторный вход выключал
 * слежение молча, и на карте человека не было до конца смены.
 */
async function wantsTracking(userId: number): Promise<boolean> {
  try {
    const own = await AsyncStorage.getItem(wantsKey(userId));
    if (own != null) return own === "true";
    const old = await AsyncStorage.getItem(OLD_WANTS_KEY);
    if (old == null) return false;
    await AsyncStorage.setItem(wantsKey(userId), old);
    await AsyncStorage.removeItem(OLD_WANTS_KEY);
    return old === "true";
  } catch {
    return false;
  }
}

/** Человек включил или выключил слежение сам. Включение спросит разрешения, если их ещё нет. */
export async function setTracking(userId: number, on: boolean): Promise<void> {
  useTrackStore.setState(on ? { wants: on } : { wants: on, gap: null });
  await AsyncStorage.setItem(wantsKey(userId), String(on)).catch(() => {});
  await inTurn(() => (on ? run(userId, true) : halt()));
}

/** Держать слежение таким, каким его оставил человек: при входе и при каждом возврате в приложение. Ничего не спрашивает. */
export function keepTracking(userId: number): Promise<void> {
  return inTurn(async () => {
    const wants = await wantsTracking(userId);
    const gap = wants ? await readGap(userId) : null;
    if ((await sessionOwner()) !== userId) return;
    useTrackStore.setState({ wants, gap });
    await (wants ? run(userId, false) : halt());
  });
}
