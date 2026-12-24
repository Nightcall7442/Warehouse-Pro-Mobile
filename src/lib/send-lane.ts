/**
 * Как работа уходит с телефона — одинаково для заказов, отметок курьера,
 * визитов, новых магазинов, продаж с машины и собранных долгов.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * У каждой очереди был свой ход отправки, и каждая ошибалась по-своему. А экран
 * сначала отправлял и только при неудаче клал в очередь: система закрывала
 * приложение, пока запрос летел, — и заказ пропадал вместе со своим ключом, а
 * набранный заново становился в офисе вторым таким же.
 *
 * ── Правила ─────────────────────────────────────────────────────────────────
 *
 *  • Сначала на диск, потом на сервер.
 *  • По одной и по порядку. Нет связи — остальные ждут, а не бьются в неё;
 *    сервер отказал одной — следующие идут дальше.
 *  • Новая отметка о том же визите или заказе заменяет прежнюю, не ушедшую:
 *    «отложен», отправленный после «посещён», откатил бы визит назад.
 *  • Одна запись не уходит дважды разом, сколько бы раз ни нажали.
 *  • Вошедший сменился — запись ждёт хозяина, без пометки об ошибке.
 */
import { errorText } from "./error-text";
import { currentUserId, isOwnedBy, shouldAutoSync } from "./queue-owner";
import { failureOf, stopsPass, type Failure } from "./send-error";

export interface Queued {
  createdAt: string;
  ownerId?: number;
  synced: boolean;
  /** false — сервер отказал по существу: сама не уйдёт. */
  retryable?: boolean;
  /** Почему не ушла в прошлый раз. */
  failure?: Failure;
  /** Сколько раз сервер споткнулся на этой записи и когда в последний. */
  attempts?: number;
  triedAt?: number;
}

/**
 * pending — ждёт; sending — уходит впервые, и человек на экране ждёт ответа:
 * в списках и на полосе её ещё нет; syncing — уходит из очереди; failed — не ушла.
 */
export type SendStatus = "pending" | "sending" | "syncing" | "failed";

export interface Mark {
  status: SendStatus;
  error?: string;
  retryable?: boolean;
  failure?: Failure;
  attempts?: number;
  triedAt?: number;
}

export type Submitted<R> =
  | { result: "sent"; value: R }
  /** На телефоне, уйдёт сама. slow — ответа ещё нет, дальше без человека. */
  | { result: "waiting"; failure: Failure | "slow"; why: string }
  /** Отказ по существу. В очереди записи нет: исправить её может только человек. */
  | { result: "refused"; why: string; error: unknown }
  /** Не ушла и на телефон не легла. */
  | { result: "lost"; why: string; error: unknown };

export type LaneName = "orders" | "deliveries" | "visits" | "shops" | "sales" | "payments";

interface LaneSpec<T extends Queued, R> {
  name: LaneName;
  list: () => T[];
  idOf: (entry: T) => string;
  /** О чём запись: визит, заказ. */
  about: (entry: T) => string;
  /** Записать состояние. Возвращает, лежит ли запись на диске. */
  mark: (id: string, mark: Mark) => Promise<boolean>;
  /** Ушла. seen — человек ещё на экране и всё узнает из ответа сам. */
  settle: (entry: T, value: R, seen: boolean) => Promise<unknown>;
  /** back — работа вернулась на экран к человеку: её снимки ещё нужны. */
  drop: (ids: string[], back?: boolean) => Promise<unknown>;
  /** still — тот же ли человек вошёл: ключ подставляется в момент каждого запроса. */
  send: (entry: T, still: () => boolean) => Promise<R>;
  /** Есть ли с чем уходить: заказ ждёт, пока уйдёт его новый магазин. */
  ready?: (entry: T) => boolean;
  running?: (on: boolean) => void;
  /** Отказ, когда человека на экране уже нет. */
  refused?: (entry: T, why: string) => void;
}

/** Вошедший сменился посреди отправки. */
export const OWNER_GONE = new Error("owner gone");

/** Восемь попыток с растущей паузой — это часа три; дальше решает человек. */
const GIVE_UP_AFTER = 8;
const MAX_PAUSE_MIN = 60;

/** Пора ли снова пробовать запись, на которой сервер споткнулся. */
export function isDue(entry: Pick<Queued, "attempts" | "triedAt">, now = Date.now()): boolean {
  if (!entry.attempts || entry.triedAt == null) return true;
  const passed = now - entry.triedAt;
  // Часы перевели назад — до прежнего времени можно ждать сутки.
  return passed < 0 || passed >= Math.min(MAX_PAUSE_MIN, 2 ** entry.attempts) * 60_000;
}

const listeners = new Set<(lane: LaneName) => void>();
/** Что-то ушло на сервер: экранам пора перечитать своё. */
export function onSent(listener: (lane: LaneName) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

type Tried<R> =
  | { result: "sent"; value: R }
  | { result: "failed"; failure: Failure; why: string; saved: boolean; error: unknown }
  /** Её уже нет, она ушла без нас или хозяин вышел. */
  | { result: "skipped" };

export function createLane<T extends Queued, R>(spec: LaneSpec<T, R>) {
  /** Что летит прямо сейчас: о чём → какая запись и когда долетит. */
  const flights = new Map<string, { id: string; landed: Promise<void> }>();
  let running = false;

  const find = (id: string) => spec.list().find(e => spec.idOf(e) === id);
  const tell = () => listeners.forEach(listener => listener(spec.name));

  /** Другие неотправленные записи того же человека о том же. */
  const others = (entry: T) => spec.list().filter(e =>
    !e.synced && spec.about(e) === spec.about(entry) && e.ownerId === entry.ownerId && spec.idOf(e) !== spec.idOf(entry));

  const drop = (entries: T[]) => (entries.length > 0 ? spec.drop(entries.map(spec.idOf)) : undefined);

  /** newest — запись только что сделана: всё остальное о том же она отменяет. */
  async function attempt(id: string, seen: () => boolean, newest = false): Promise<Tried<R>> {
    const found = find(id);
    if (!found) return { result: "skipped" };
    const about = spec.about(found);
    // Прежняя отметка о том же ещё летит: её исход решает, что застанет наша.
    while (flights.has(about)) await flights.get(about)?.landed;

    const entry = find(id);
    if (!entry || entry.synced) return { result: "skipped" };
    const userId = currentUserId();
    if (!isOwnedBy(entry, userId)) {
      await spec.mark(id, { status: "pending" });
      return { result: "skipped" };
    }

    let land = () => {};
    flights.set(about, { id, landed: new Promise<void>(resolve => { land = resolve; }) });
    try {
      if (newest) await drop(others(entry));
      await spec.mark(id, { status: seen() ? "sending" : "syncing" });
      const value = await spec.send(entry, () => currentUserId() === userId);
      // Ушла — что бы ни случилось с записью об этом на телефоне. Прежний отказ
      // по тому же визиту или заказу после этого уже ни о чём.
      await spec.settle(entry, value, seen()).catch(() => undefined);
      await drop(others(entry).filter(e => e.createdAt < entry.createdAt));
      return { result: "sent", value };
    } catch (error) {
      if (error === OWNER_GONE) {
        await spec.mark(id, { status: "pending" });
        return { result: "skipped" };
      }
      const failure = failureOf(error);
      const why = errorText(error);
      const stumbled = failure === "broken" || failure === "denied";
      const attempts = stumbled ? (entry.attempts ?? 0) + 1 : entry.attempts;
      const retryable = failure !== "refused" && !(failure === "broken" && (attempts ?? 0) >= GIVE_UP_AFTER);
      const saved = await spec.mark(id, {
        status: "failed", error: why, failure, retryable, attempts,
        triedAt: stumbled ? Date.now() : entry.triedAt,
      });
      if (!retryable && !seen()) spec.refused?.(entry, why);
      return { result: "failed", failure, why, saved, error };
    } finally {
      flights.delete(about);
      land();
    }
  }

  return {
    /** Всё своё, по порядку. now — нажал человек: паузы между попытками не ждём. */
    async pass({ now = false }: { now?: boolean } = {}): Promise<{ synced: number; failed: number }> {
      if (running) return { synced: 0, failed: 0 };
      running = true;
      spec.running?.(true);
      let synced = 0;
      let failed = 0;
      try {
        const userId = currentUserId();
        const due = spec.list()
          .filter(e => shouldAutoSync(e, userId) && (now || isDue(e)))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          .map(spec.idOf);
        for (const id of due) {
          // Токен подставляется в момент запроса: вышел А, вошёл Б — остальное
          // ушло бы под Б.
          if (currentUserId() !== userId) break;
          // Пока шли предыдущие, запись могли убрать, отправить с экрана или
          // дать ей настоящий магазин.
          const entry = find(id);
          if (!entry || !shouldAutoSync(entry, userId) || flights.has(spec.about(entry))) continue;
          if (spec.ready && !spec.ready(entry)) continue;
          const tried = await attempt(id, () => false);
          if (tried.result === "sent") synced++;
          if (tried.result !== "failed") continue;
          failed++;
          if (stopsPass(tried.failure)) break;
        }
        return { synced, failed };
      } finally {
        running = false;
        spec.running?.(false);
        if (synced > 0) tell();
      }
    },

    /** Ещё раз, по кнопке. Возвращает, ушла ли. */
    async retry(id: string): Promise<boolean> {
      const entry = find(id);
      if (!entry || entry.synced || !isOwnedBy(entry, currentUserId())) return false;
      if (spec.ready && !spec.ready(entry)) return false;
      const { result } = await attempt(id, () => false);
      if (result === "sent") tell();
      return result === "sent";
    },

    /**
     * Отправить только что записанное, пока человек смотрит на экран.
     *
     * patience — сколько он ждёт. На слабой связи ответ идёт минутами, а у
     * человека следующий магазин: дальше запись уходит без него, и об отказе он
     * узнает из сообщения и из списка.
     *
     * keep — запись лежала в очереди и раньше, её исправляли. Отказали снова —
     * остаётся там же, уже исправленная: уйдёт человек с экрана — не пропадёт.
     */
    async submit(id: string, saved: boolean, patience?: number, keep = false): Promise<Submitted<R>> {
      let seen = true;
      const flight = attempt(id, () => seen, true);
      let timer: ReturnType<typeof setTimeout> | undefined;
      // Не легла на диск — ждём до конца: кроме ответа, её ничто не спасёт.
      const enough = saved && patience
        ? new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), patience); })
        : null;
      const tried = await (enough ? Promise.race([flight, enough]) : flight);
      clearTimeout(timer);

      if (!tried) {
        seen = false;
        void flight.then(late => { if (late.result === "sent") tell(); });
        // Ответ мог прийти в тот же миг — тогда состояние уже записано.
        if ([...flights.values()].some(f => f.id === id)) await spec.mark(id, { status: "syncing" });
        return { result: "waiting", failure: "slow", why: "" };
      }
      if (tried.result === "sent") { tell(); return { result: "sent", value: tried.value }; }
      if (tried.result === "skipped") return { result: "waiting", failure: "busy", why: "" };
      const { failure, why, error } = tried;
      if (failure === "refused") {
        if (!keep) await spec.drop([id], true);
        return { result: "refused", why, error };
      }
      if (!tried.saved) { await spec.drop([id], true); return { result: "lost", why, error }; }
      return { result: "waiting", failure, why };
    },

    /** Убрать: передумали или запись не легла на диск. */
    drop: (id: string) => spec.drop([id]),

    /** Что новая запись вытеснит из очереди: всё о том же, кроме уже летящего. */
    replacedBy(entry: T): string[] {
      const flying = flights.get(spec.about(entry))?.id;
      return others(entry).map(spec.idOf).filter(id => id !== flying);
    },
  };
}
