import * as TaskManager from "expo-task-manager";
import * as Location from "expo-location";
import { batteryPercent } from "./lib/battery";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { saveLocation } from "./api";
import { SecureStore } from "./storage";

const BACKGROUND_LOCATION_TASK = "background-location-task";

/**
 * Points we captured but couldn't upload yet.
 *
 * An agent's route runs through places with no signal, and a dropped point is a
 * hole in the route history that nothing can reconstruct later. The buffer is
 * capped so a long dead zone can't grow it without bound — oldest points go
 * first, since the recent ones are what the office actually looks at.
 */
const PENDING_KEY = "pending_locations";
// 2000 точек ≈ 200 КБ JSON — безопасно для AsyncStorage. Двухсот хватало на
// 12 минут езды без связи: за городом мёртвые зоны длиннее, и начало отрезка
// стиралось навсегда.
//
// Предел общий на телефон, а не на человека: точки теперь переживают выход
// (см. ownerId), и предел «на каждого» рос бы со сменщиками без конца.
// Вытесняются самые старые — обычно это точки того, кто давно не входил.
const PENDING_MAX = 2000;

/**
 * Сколько точек отдаём за один заход и какая пауза между ними.
 *
 * Раньше буфер выливался целиком, точка за точкой без пауз. Двести накопленных
 * за день точек съедали минутный лимит запросов агента подчистую: сервер начинал
 * отвечать 429 и буферу, и экранным запросам — каталог с планами переставали
 * грузиться прямо во время объезда. Теперь заход отдаёт порцию и уходит; остаток
 * дождётся следующей точки от системы, то есть не дольше двух минут.
 */
const FLUSH_BATCH = 20;
const FLUSH_GAP_MS = 250;

const delay = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

export interface PendingPoint {
  lat: number;
  lng: number;
  accuracy: number;
  batteryLevel?: number;
  /** Координаты подменены (так сказала система). */
  mocked?: boolean;
  /**
   * Когда точка снята, в формате ISO.
   *
   * Буфер копится, пока агент вне зоны покрытия, и заливается пачкой при
   * первом сигнале. Без этого поля сервер ставил время получения: на карте
   * агент весь день «стоял» на месте последней связи, а в 17:40 мгновенно
   * проезжал весь маршрут, и ответить, где он был в два часа дня, было нечем.
   *
   * Необязательное: точки, уже лежащие в буфере со времён прежней версии,
   * времени съёмки не имеют, и отбрасывать их из-за этого нельзя.
   */
  recordedAt?: string;
  /**
   * Чья точка — номер вошедшего в момент съёмки.
   *
   * Буфер переживает выход и 401: истёкший токен раньше стирал тому же агенту
   * до трёх часов маршрута без связи. Отправляются только точки вошедшего —
   * сервер пишет автора из токена, и чужая точка стала бы следом сменщика.
   * Точки без поля — из прежней версии, она чистила буфер при каждом выходе,
   * значит они того, кто вошёл сейчас.
   */
  ownerId?: number;
}

/**
 * Кто сейчас владелец телефона — последний вошедший (профиль, который пишет
 * store/auth). Переживает 401: точки, снятые до того, как трекинг
 * остановился, остаются его. Вход другого человека и выход этот профиль
 * сбрасывают. Из хранилища, а не из стора: фоновая задача на Android
 * поднимается без экранов, и стор там пуст.
 *
 * Сначала gps_owner из AsyncStorage (store/auth, writeCachedUser): SecureStore
 * на заблокированном iPhone не читается, и из-за него терялась вся пачка
 * точек. Профиль из SecureStore — только если номера ещё нет (поставлено до
 * этой версии и приложение с тех пор не открывали).
 */
async function sessionOwner(): Promise<number | null> {
  try {
    const own = await AsyncStorage.getItem("gps_owner");
    if (own != null) return Number(own);
    const raw = await SecureStore.getItemAsync("cached_user");
    const id = raw ? (JSON.parse(raw) as { id?: unknown }).id : null;
    return typeof id === "number" ? id : null;
  } catch {
    return null;
  }
}

async function readPending(): Promise<PendingPoint[]> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_KEY);
    return raw ? (JSON.parse(raw) as PendingPoint[]) : [];
  } catch {
    return [];
  }
}

async function writePending(points: PendingPoint[]): Promise<void> {
  try {
    await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(points.slice(-PENDING_MAX)));
  } catch { /* buffer is best-effort */ }
}

/*
  Буфер трогает не один поток: фоновая задача на каждую точку от системы,
  ручная точка с экрана, точка при отметке визита и проход при возврате связи.
  Два одновременных «прочитать → отправить → записать остаток» теряют точки:
  последний писатель затирает то, что дописал первый. Все обращения к буферу
  идут по одному, в порядке поступления.
*/
let turn: Promise<unknown> = Promise.resolve();
function withBuffer<T>(fn: () => Promise<T>): Promise<T> {
  const next = turn.then(fn, fn);
  turn = next.catch(() => undefined);
  return next;
}

/**
 * Did the server permanently reject the point, or should it be retried?
 *
 * No response at all means no signal — the normal condition out on a route.
 * A response means the server was reached, but only a definite client-side
 * rejection (bad coordinates etc., 4xx other than 401/403) means the point
 * itself is unsalvageable. 401/403 mean the session token needs refreshing,
 * not that the point was bad — discarding on those was wiping a whole day's
 * buffered route the moment the token expired mid-shift.
 *
 * 429 и 408 — то же самое по сути: сервер не сказал «точка плохая», он сказал
 * «не сейчас». 429 приходит от общего для пользователя лимита запросов, и
 * попадал на него как раз тот, кто вернулся из долгого офлайна с полным
 * буфером: после первого отказа цикл за секунды удалял все оставшиеся точки,
 * и маршрут за время отсутствия связи стирался навсегда — дыра на карте
 * супервайзера и пустой отчёт по посещениям, восстановить неоткуда.
 */
function isPermanentlyRejected(e: unknown): boolean {
  const status = (e as { response?: { status?: number } })?.response?.status;
  if (status == null) return false;
  // Отказ по роли — навсегда для этого человека, в отличие от остальных 403.
  if (status === 403) return isRoleRefusal(e);
  if (status === 401 || status === 408 || status === 429) return false;
  return status >= 400 && status < 500;
}

/*
  «У вашей роли нет прав» — единственный 403, который не пройдёт сам.

  Курьер до серверной правки получал его на каждую точку: ручка принимала
  только агентов. 403 считался «сессия, подписка — подождём», и первая же
  точка курьера вставала пробкой: проход останавливался на ней, а буфер
  копил день за днём до предела в 2000 точек — и вытеснял точки, которые
  ушли бы. Теперь курьерам ручку открыли, а отказ по роли (сервер старой
  версии, роль, которой след не нужен) выбрасывает точку, а не держит буфер.

  Отказ по подписке — тоже 403, но он кончается продлением в офисе: такие
  точки ждут. Различаются они только текстом сервера; текст сверяется на всех
  языках, на которых сервер его отдаёт (заголовок x-lang).
*/
const ROLE_REFUSAL = new Set([
  "Insufficient permissions",
  "Нет доступа: у вашей роли нет прав на это.", // i18n-ignore: текст сервера для сверки, не экран
  "Ruxsat yo'q: rolingizda bunga huquq yo'q.",
]);

function isRoleRefusal(e: unknown): boolean {
  const data = (e as { response?: { data?: { error?: { json?: { message?: unknown }; message?: unknown } } } })?.response?.data;
  const message = data?.error?.json?.message ?? data?.error?.message;
  return typeof message === "string" && ROLE_REFUSAL.has(message);
}

/**
 * Сколько точка может ждать связи. Сервер старше недели время съёмки не
 * принимает (agent.saveLocation: sanitizeRecordedAt) и ставит время приёма —
 * точка недельной давности легла бы на карту «сейчас», посреди чужого дня.
 */
const POINT_MAX_AGE_MS = 7 * 24 * 60 * 60_000;

function tooOld(point: PendingPoint, now: number): boolean {
  if (!point.recordedAt) return false;
  const at = Date.parse(point.recordedAt);
  return Number.isFinite(at) && now - at > POINT_MAX_AGE_MS;
}

/**
 * Drain whatever the last dead zone left behind, oldest first — порцией.
 *
 * Зовётся и снаружи — проходом синхронизации при старте и возврате связи:
 * у агента без фонового сбора точки визитов и ручные точки без этого лежали
 * в буфере до тех пор, пока фоновая задача не принесёт следующую — то есть
 * никогда.
 */
export function flushPendingLocations(): Promise<void> {
  return withBuffer(async () => {
    const pending = await readPending();
    if (pending.length === 0) return;
    // Никто не вошёл — отправлять не под кем. Чужие точки пропускаются и
    // лежат, пока не войдёт их хозяин.
    const owner = await sessionOwner();
    if (owner == null) return;

    const remaining = [...pending];
    let sent = 0;
    let i = 0;
    while (i < remaining.length && sent < FLUSH_BATCH) {
      const point = remaining[i];
      if ((point.ownerId ?? owner) !== owner) { i += 1; continue; }
      // Неделю пролежавшая точка сервером не будет понята правильно (см. tooOld).
      if (tooOld(point, Date.now())) { remaining.splice(i, 1); continue; }
      // Хозяин — перед каждой точкой, а не раз на пачку: токен подставляется
      // в момент запроса (src/api.ts), а запрос висит до таймаута. А вышел,
      // пока висела первая точка, вошёл Б — и остаток пачки А уходил следом
      // Б. Сменился или никого — остаток ждёт хозяина.
      if ((await sessionOwner()) !== owner) break;
      try {
        await saveLocation(point.lat, point.lng, point.accuracy, point.batteryLevel, point.recordedAt, point.mocked);
        remaining.splice(i, 1);
        sent += 1;
        // Пауза между точками: залп подряд упирается в лимит запросов и роняет
        // заодно экранные запросы того же агента.
        if (i < remaining.length && sent < FLUSH_BATCH) await delay(FLUSH_GAP_MS);
      } catch (e) {
        // Still offline, or session needs refreshing — stop draining and keep
        // the rest for the next fix. Only a point the server definitively
        // rejected as bad data is not worth retrying forever.
        if (isPermanentlyRejected(e)) remaining.splice(i, 1);
        else break;
      }
    }
    await writePending(remaining);
  });
}

TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    if (__DEV__) console.error("Background location task error:", error);
    return;
  }

  // The OS hands us the fix(es) it already took. Calling getCurrentPositionAsync()
  // here instead — as this task used to — throws that away and forces a second,
  // slower acquisition that routinely times out indoors or in a warehouse, which
  // is precisely where agents spend their day.
  //
  // After a signal gap the OS delivers everything it accumulated as ONE batch
  // (that's what deferredUpdatesInterval buys) — taking only the last entry
  // silently dropped every other point in the gap, which is exactly the route
  // history a dead zone makes irreplaceable.
  const locations = (data as { locations?: Location.LocationObject[] } | null)?.locations;
  if (!locations || locations.length === 0) return;
  // Хозяин — до отправки: 401 на первой же точке гасит сессию, и после него
  // спросить было бы уже не у кого. Никто не вошёл — точка ничья, её не
  // копим: отдать её потом можно только под чужим именем.
  const ownerId = await sessionOwner();
  if (ownerId == null) return;

  const batteryLevel = await batteryPercent();
  const points: PendingPoint[] = locations.map((location) => ({
    lat: location.coords.latitude,
    lng: location.coords.longitude,
    accuracy: location.coords.accuracy ?? 999,
    batteryLevel,
    // Время берётся у самой координаты, а не «сейчас»: система могла отдать
    // накопленную точку с задержкой, и её собственная метка точнее.
    recordedAt: new Date(location.timestamp).toISOString(),
    mocked: location.mocked === true,
    ownerId,
  }));

  const toBuffer: PendingPoint[] = [];
  // Как только сервер отказал по причине, которую можно пережить (нет сети,
  // 429 от лимита запросов), остальные точки этой пачки даже не пробуем: после
  // разрыва связи система отдаёт разом всё накопленное, и отправка десятков
  // точек подряд в уже отказывающий сервер только добивала лимит агента —
  // вместе с ним переставали грузиться каталог и планы на его же экране.
  let serverRefusing = false;
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    // Хозяин — перед каждой отправкой, как в flushPendingLocations: сменился
    // посреди пачки — остаток в буфер под своим хозяином, а не под чужим токеном.
    if (serverRefusing || (i > 0 && (await sessionOwner()) !== ownerId)) { toBuffer.push(point); continue; }
    try {
      await saveLocation(point.lat, point.lng, point.accuracy, point.batteryLevel, point.recordedAt, point.mocked);
      if (i < points.length - 1) await delay(FLUSH_GAP_MS);
    } catch (e) {
      if (__DEV__) console.warn("Background location upload failed, buffering:", e);
      // Tracking deliberately stays on. The previous version stopped itself after
      // five consecutive failures — and since a lost connection produced exactly
      // that, driving through one dead zone silently killed GPS for the rest of
      // the day, with no way back until the agent reopened the GPS tab by hand.
      if (!isPermanentlyRejected(e)) { toBuffer.push(point); serverRefusing = true; }
    }
  }
  if (toBuffer.length > 0) await bufferLocation(...toBuffer);
  // Разбирать накопленное имеет смысл только если сервер сейчас отвечает.
  if (!serverRefusing) await flushPendingLocations();
});

/**
 * Положить точку в буфер, когда отправить её прямо сейчас не вышло.
 *
 * Нужна экрану ручной отправки: он звал saveLocation напрямую и при обрыве
 * связи терял точку совсем, хотя рядом лежал этот буфер, аккуратно сделанный
 * для фоновых точек. Дыра в маршруте, которую потом нечем восстановить.
 *
 * Буфер выливается сам при следующей точке от системы, то есть не дольше двух
 * минут после возвращения связи.
 */
export function bufferLocation(...points: PendingPoint[]): Promise<void> {
  return withBuffer(async () => {
    // Точку с экрана хозяин получает здесь: вызывающий о нём не знает.
    const owner = await sessionOwner();
    const owned = points.flatMap(p => {
      const ownerId = p.ownerId ?? owner;
      return ownerId == null ? [] : [{ ...p, ownerId }];
    });
    if (owned.length === 0) return;
    const pending = await readPending();
    await writePending([...pending, ...owned]);
  });
}

/**
 * Конец сессии: точкам без хозяина (из прежней версии) — хозяина или вон.
 *
 * Прежняя версия стирала буфер при каждом конце сессии, значит такие точки
 * сняты в той сессии, что кончается сейчас, — у того, чей профиль ещё лежит
 * на телефоне. После 401 он лежит (перехватчик профиль не стирает), и точки
 * отдаются ему: раньше они выбрасывались, и истёкший токен уносил агенту
 * маршрут, снятый без связи до обновления. При выходе и входе профиль
 * стирается раньше, хозяина не назвать — точки уходят, иначе
 * flushPendingLocations приписал бы их следующему вошедшему, то есть
 * сменщику. Точки с хозяином не трогаются.
 */
export function settleUnownedPoints(): Promise<void> {
  return withBuffer(async () => {
    const pending = await readPending();
    if (pending.every(p => p.ownerId != null)) return;
    const owner = await sessionOwner();
    await writePending(pending.flatMap(p => (p.ownerId != null ? [p] : owner != null ? [{ ...p, ownerId: owner }] : [])));
  });
}

export async function startBackgroundTracking(): Promise<{ success: boolean; reason?: string }> {
  try {
    // Check foreground permission first
    const { status: fgStatus } = await Location.getForegroundPermissionsAsync();
    if (fgStatus !== "granted") {
      const { status: newFgStatus } = await Location.requestForegroundPermissionsAsync();
      if (newFgStatus !== "granted") {
        return { success: false, reason: "foreground_permission_denied" };
      }
    }

    // Request background permission
    const { status } = await Location.requestBackgroundPermissionsAsync();
    if (status !== "granted") {
      return { success: false, reason: "background_permission_denied" };
    }

    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_LOCATION_TASK);
    if (!isRegistered) {
      await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
        accuracy: Location.Accuracy.Balanced,
        distanceInterval: 50, // Only update if moved 50m
        // deferredUpdatesInterval только копит точки в фоне и отдаёт пачкой —
        // без timeInterval Balanced снимал точку на каждые 50 м, но не реже раза
        // в 3 секунды: ~1000 точек в час езды, батарея и лимит запросов. Обещано
        // на экране «не чаще раза в 2 минуты» — вот оно.
        timeInterval: 120_000,
        deferredUpdatesInterval: 120_000, // Max once per 2 minutes
        showsBackgroundLocationIndicator: true,
        // iOS по умолчанию сам ставит обновления на паузу у стоящего агента
        // (магазин, обед) и не возобновляет, пока приложение не выйдет на экран.
        pausesUpdatesAutomatically: false,
        activityType: Location.ActivityType.OtherNavigation,
        foregroundService: {
          notificationTitle: "Warehouse Pro",
          notificationBody: "Геолокация активна",
          notificationColor: "#4b6cf6",
        },
      });
    }
    // Coming back into coverage is the natural moment to clear the backlog.
    void flushPendingLocations();
    return { success: true };
  } catch (e) {
    /*
      Expo Go на iPhone: фоновой геолокации в чужом приложении Apple не даёт
      (ERR_LOCATION_INFO_PLIST — записей в Info.plist самого Expo Go нет).
      Это ожидаемо, а не поломка: в собранном приложении всё работает.
      console.error здесь выбрасывал красную плашку прямо на показе.
    */
    const code = (e as { code?: string })?.code ?? String(e);
    if (typeof code === "string" && code.includes("ERR_LOCATION_INFO_PLIST")) {
      if (__DEV__) console.log("Background tracking unavailable in Expo Go on iOS — foreground fallback");
      return { success: false, reason: "background_unavailable_in_expo_go" };
    }
    if (__DEV__) console.warn("Failed to start background tracking:", e);
    return { success: false, reason: "unknown_error" };
  }
}

export async function stopBackgroundTracking(): Promise<void> {
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_LOCATION_TASK);
    if (isRegistered) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    }
  } catch (e) {
    if (__DEV__) console.error("Failed to stop background tracking:", e);
  }
}

export async function isBackgroundTrackingActive(): Promise<boolean> {
  try {
    return await TaskManager.isTaskRegisteredAsync(BACKGROUND_LOCATION_TASK);
  } catch {
    return false;
  }
}
