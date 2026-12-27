/**
 * Точки GPS на телефоне: сначала на диск, потом в сеть.
 *
 * Раньше точка попадала на диск, только когда сервер отказал: приложение
 * закрыли, пока висел запрос, — и точки не стало. А отправка накопленного
 * держала очередь к буферу до ответа сервера: сессия кончилась посреди неё —
 * выход ждал буфер, буфер ждал выход, экран входа не появлялся, и заказы с
 * визитами не уходили до перезапуска. Теперь порция берётся с диска, уходит
 * без замка, и только принятое убирается.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { saveLocation, saveLocations } from "../api";
import { SecureStore } from "../storage";
import { noticeGap } from "./track-gap";
import { kmBetween } from "./way";

const PENDING_KEY = "pending_locations";
/**
 * 2000 точек ≈ 200 КБ — столько хранилище держит без труда, и это несколько
 * дней без связи. Предел общий на телефон: точки переживают выход, и предел
 * «на каждого» рос бы со сменщиками без конца. Уходят самые старые.
 */
const PENDING_MAX = 2000;
/** Больше сервер за раз не берёт (web api/services/agent-points, MAX_POINTS). */
const PART = 200;
/** Старый сервер пачкой не умеет: по одной, с паузой и не больше двадцати за проход — иначе лимит запросов не оставит места экранам. */
const SINGLES_PER_PASS = 20;
const SINGLES_GAP_MS = 250;

export interface PendingPoint {
  lat: number;
  lng: number;
  accuracy: number;
  batteryLevel?: number;
  /** Координаты подменены (так сказала система). */
  mocked?: boolean;
  /** Когда точка снята. У точек прежней версии времени нет, выбрасывать их из-за этого нельзя. */
  recordedAt?: string;
  /**
   * Чья точка — номер вошедшего в момент съёмки. Сервер пишет автора из
   * ключа входа, и чужая точка стала бы следом сменщика: уходят только свои.
   * Без поля — из прежней версии, она чистила буфер при каждом выходе.
   */
  ownerId?: number;
}

/**
 * Кто сейчас владелец телефона — последний вошедший. Переживает 401.
 *
 * Из хранилища, а не из стора: задача поднимается без экранов, и стор там
 * пуст. Сначала gps_owner (store/auth, writeCachedUser): SecureStore на
 * запертом iPhone не читается, и из-за него терялась вся пачка точек.
 */
export async function sessionOwner(): Promise<number | null> {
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

/** false — память телефона переполнена, записать не вышло. */
async function writePending(points: PendingPoint[]): Promise<boolean> {
  try {
    await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(points.slice(-PENDING_MAX)));
    return true;
  } catch {
    return false;
  }
}

/*
  Буфер трогают фоновая задача, экран, визит и проход при возврате связи. Два
  одновременных «прочитать → записать» теряют точки, поэтому по одному. Сеть
  под этим замком не ждут никогда — см. шапку.
*/
let turn: Promise<unknown> = Promise.resolve();
function withBuffer<T>(fn: () => Promise<T>): Promise<T> {
  const next = turn.then(fn, fn);
  turn = next.catch(() => undefined);
  return next;
}

const keyOf = (p: PendingPoint) => `${p.recordedAt ?? ""}|${p.lat}|${p.lng}`;
const statusOf = (e: unknown) => (e as { response?: { status?: number } } | null)?.response?.status;

/**
 * Сервер назвал точку негодной — а не просто «не сейчас»?
 *
 * Негодная — только 400 и 422. Нет ответа — нет связи; 401 и 403 — кончилась
 * сессия или подписка; 404 бывает, пока сервер обновляется; 429 — «позже».
 * Точка во всём этом ни при чём, а удаляли как раз те, что накопились за день
 * без связи, — дыра на карте и пустой отчёт о визитах.
 */
const isRefused = (e: unknown) => [400, 422].includes(statusOf(e) ?? 0);

/** Что сказал сервер о негодных точках — для того, кто ждёт судьбу своей (sendPoint). */
const refusals = new Map<string, unknown>();
let singles = false;

/** Отдать точки серверу. undefined — приняты или безнадёжны, иначе — что помешало. */
async function deliver(points: PendingPoint[]): Promise<unknown> {
  try {
    if (singles) {
      const [p] = points;
      await saveLocation(p.lat, p.lng, p.accuracy, p.batteryLevel, p.recordedAt, p.mocked);
    } else await saveLocations(points);
    return undefined;
  } catch (e) {
    if (!singles && statusOf(e) === 404) { singles = true; return "old_server"; }
    if (!isRefused(e)) return e ?? new Error("unknown");
    // Одна негодная точка заворачивает всю пачку: делим, пока не останется она одна.
    if (points.length === 1) { refusals.set(keyOf(points[0]), e); return undefined; }
    const half = points.length >> 1;
    return (await deliver(points.slice(0, half))) ?? (await deliver(points.slice(half)));
  }
}

async function drain(): Promise<unknown> {
  const owner = await sessionOwner();
  if (owner == null) return null;
  // Каждый проход начинается с пачки: 404 мог дать и новый сервер, пока обновлялся.
  singles = false;
  for (let alone = 0; alone < SINGLES_PER_PASS;) {
    const part = await withBuffer(async () => (await readPending()).filter(p => (p.ownerId ?? owner) === owner).slice(0, singles ? 1 : PART));
    // Хозяин — перед каждой отправкой: ключ входа подставляется в миг запроса,
    // и остаток точек одного ушёл бы следом другого, вошедшего посреди прохода.
    if (part.length === 0 || (await sessionOwner()) !== owner) return null;
    const problem = await deliver(part);
    if (problem === "old_server") continue;
    if (problem !== undefined) return problem;
    const done = new Set(part.map(keyOf));
    const cleared = await withBuffer(async () => writePending((await readPending()).filter(p => !done.has(keyOf(p)))));
    // Не убралось с диска — следующая порция была бы той же самой, и так без конца.
    if (!cleared) return null;
    if (!singles) continue;
    alone += 1;
    await new Promise(resolve => { setTimeout(resolve, SINGLES_GAP_MS); });
  }
  return null;
}

let running: Promise<unknown> | null = null;
let again = false;

/** Отправить накопленное, старые вперёд. null — ушло всё, что могло, иначе — ошибка, на которой остановились. */
export function flushPendingLocations(): Promise<unknown> {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      let problem: unknown;
      do { again = false; problem = await drain(); } while (again && problem === null);
      return problem;
    } finally {
      // Здесь, а не после обещания: просьба, пришедшая в этот зазор, осталась бы без прохода.
      running = null;
    }
  })();
  return running;
}

/** Точки — на диск. Хозяин ставится здесь; никто не вошёл — точка ничья, её не копим. false — записать некуда. */
export function bufferLocation(...points: PendingPoint[]): Promise<boolean> {
  return withBuffer(async () => {
    const owner = await sessionOwner();
    const owned = points.flatMap(p => {
      const ownerId = p.ownerId ?? owner;
      return ownerId == null ? [] : [{ ...p, ownerId }];
    });
    return owned.length === 0 || writePending([...(await readPending()), ...owned]);
  });
}

/** sent — на сервере; kept — лежит в телефоне и уйдёт сама; refused — сервер назвал точку негодной. */
export interface SendResult { state: "sent" | "kept" | "refused"; problem?: unknown }

/** Точки — на диск и сразу в сеть. Диск полон — прямо в сеть: иначе у телефона с забитой памятью следа не было бы вовсе. */
export async function sendPoints(...points: PendingPoint[]): Promise<SendResult> {
  const mine = new Set(points.map(keyOf));
  const stored = await bufferLocation(...points);
  await rememberLast(points);
  const problem = stored ? await flushPendingLocations() : await deliver(points);
  const refused = [...mine].map(k => refusals.get(k)).find(e => e !== undefined);
  mine.forEach(k => refusals.delete(k));
  if (refused !== undefined) return { state: "refused", problem: refused };
  const left = stored ? (await withBuffer(readPending)).some(p => mine.has(keyOf(p))) : problem !== undefined;
  return left ? { state: "kept", problem: problem ?? undefined } : { state: "sent" };
}

/** Сколько своих точек ждёт отправки. */
export async function waitingPoints(): Promise<number> {
  const owner = await sessionOwner();
  return owner == null ? 0 : (await withBuffer(readPending)).filter(p => (p.ownerId ?? owner) === owner).length;
}

/**
 * Конец сессии: точкам без хозяина (из прежней версии) — хозяина или вон.
 *
 * После 401 профиль ещё лежит на телефоне, и точки достаются ему. При выходе и
 * входе он уже стёрт, хозяина не назвать — точки уходят: иначе следующий
 * вошедший отправил бы их как свои. Точки с хозяином не трогаются.
 */
export function settleUnownedPoints(): Promise<void> {
  return withBuffer(async () => {
    const pending = await readPending();
    if (pending.every(p => p.ownerId != null)) return;
    const owner = await sessionOwner();
    await writePending(pending.flatMap(p => (p.ownerId != null ? [p] : owner != null ? [{ ...p, ownerId: owner }] : [])));
  });
}

/* ── Что из снятого стоит хранить ────────────────────────────────────────── */

const LAST_KEY = "gps_last_point";
interface LastPoint { ownerId: number; lat: number; lng: number; accuracy: number; at: string }

/** Человеку обещано «не чаще раза в две минуты»; десять секунд — на неточность таймеров системы. */
export const EVERY_MS = 110_000;
/** Стоящий отмечается раз в десять минут: иначе он на карте «пропал», хотя сидит у клиента. */
const STILL_MS = 590_000;
const MOVED_M = 50;
/** Хуже этого сервер точку к визиту не прикладывает (web api/services/visit-geo). */
export const ROUGH_M = 200;

async function readLast(ownerId: number): Promise<LastPoint | null> {
  try {
    const last = JSON.parse((await AsyncStorage.getItem(LAST_KEY)) ?? "null") as LastPoint | null;
    return last?.ownerId === ownerId ? last : null;
  } catch {
    return null;
  }
}

async function rememberLast(points: PendingPoint[]): Promise<void> {
  const ownerId = points[0].ownerId ?? (await sessionOwner());
  if (ownerId == null) return;
  const spot = (p: PendingPoint) => ({ lat: p.lat, lng: p.lng, accuracy: p.accuracy, at: p.recordedAt ?? new Date().toISOString() });
  // Пока прошлая точка не затёрта: не молчал ли телефон всю дорогу между ними.
  await noticeGap(ownerId, await readLast(ownerId), spot(points[0]));
  const last: LastPoint = { ownerId, ...spot(points[points.length - 1]) };
  await AsyncStorage.setItem(LAST_KEY, JSON.stringify(last)).catch(() => {});
}

/** Когда телефон в последний раз знал, где он. null — ещё ни разу. */
export async function lastPointAt(): Promise<number | null> {
  const owner = await sessionOwner();
  const last = owner == null ? null : await readLast(owner);
  return last ? Date.parse(last.at) : null;
}

/** Есть ли в точке новое: человек ушёл — или место наконец известно точно. Дрожание по вышкам связи — не дорога. */
function isNews(last: LastPoint, p: PendingPoint): boolean {
  if (last.accuracy > ROUGH_M && p.accuracy <= ROUGH_M) return true;
  const metres = 1000 * kmBetween({ latitude: last.lat, longitude: last.lng }, { latitude: p.lat, longitude: p.lng });
  return metres >= Math.max(MOVED_M, last.accuracy, p.accuracy);
}

/**
 * Из снятого системой — то, что пойдёт на карту.
 *
 * iPhone снимает точку каждые пятьдесят метров: за рулём это двести штук за
 * четверть часа, и лимит записей кончался — не отмечались визиты. Android
 * снимает раз в две минуты и у стоящего: из них хватает одной в десять минут.
 */
export async function keepWorthy(ownerId: number, points: PendingPoint[]): Promise<PendingPoint[]> {
  let last = await readLast(ownerId);
  const kept: PendingPoint[] = [];
  for (const p of points) {
    const at = p.recordedAt ?? new Date().toISOString();
    // Модуль: часы телефона переводят и назад, а разница не должна заглушить точки на час.
    const gone = last ? Math.abs(Date.parse(at) - Date.parse(last.at)) : Infinity;
    if (last && gone < STILL_MS && !(gone >= EVERY_MS && isNews(last, p))) continue;
    kept.push(p);
    last = { ownerId, lat: p.lat, lng: p.lng, accuracy: p.accuracy, at };
  }
  return kept;
}
