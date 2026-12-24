/**
 * Отметки визитов, снимки и отчёты мерчандайзера, ещё не ушедшие с телефона.
 *
 * Как они уходят — в lib/send-lane. Снимок лежит файлом, а не в самой записи: у
 * хранилища предел в несколько мегабайт, и день из двадцати фото в него не влез
 * бы. Готовится и грузится файл при отправке.
 */
import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  saveVisitPhoto, submitVisitReport, updatePlanStatus,
  type NoOrderChoice, type Plan, type SubmitReportInput,
} from "../api";
import { tt } from "../i18n";
import { dropPhoto, keepPhoto } from "../lib/keep-photo";
import { adoptOwnerless, currentUserId, giveOwnerless, isOwnedBy } from "../lib/queue-owner";
import { isRetryableError } from "../lib/send-error";
import { createLane, OWNER_GONE, type Queued, type SendStatus, type Submitted } from "../lib/send-lane";
import { sendPhoto } from "../lib/send-photo";
import { uuidv4 } from "../lib/uuid";
import { notify } from "./toast";

/** Отчёт мерчандайзера. Снимок — файл на телефоне, а после загрузки ссылка. */
export interface VisitReport {
  shopId: number;
  checklist: SubmitReportInput["checklist"];
  competitorNotes?: string;
  photos: ReportPhoto[];
}
export interface ReportPhoto { uri?: string; url?: string }

export interface VisitAction extends Queued {
  id: string;
  planId: number;
  status: Plan["status"];
  /** Файл снимка; грузится при отправке. */
  photoUri?: string;
  /** Снимок уже загружен, осталось привязать к визиту. */
  photoUrl?: string;
  /** Почему визит без заказа: уходит вместе с отметкой, тем же запросом. */
  noOrder?: NoOrderChoice;
  report?: VisitReport;
  /** Чей визит — для списка «Не отправлено»: плана под рукой уже может не быть. */
  shopName?: string;
  status_?: SendStatus;
  error?: string;
}

/** Что экран знает об отметке; остальное ставит очередь. */
export type NewVisit = Pick<VisitAction, "planId" | "status" | "photoUri" | "photoUrl" | "noOrder" | "report" | "shopName" | "ownerId">;

/** photoLost — файл снимка пропал с телефона: визит отмечен, но без него. */
export interface VisitSent { photoLost: boolean }

const KEY = "pending_visit_actions";

interface VisitQueue {
  actions: VisitAction[];
  loaded: boolean;
  syncing: boolean;
  load: () => Promise<void>;
  /** Записи без хозяина — этому хозяину (см. одноимённое в store/offline). */
  settleOwnerless: (ownerId: number) => Promise<void>;
  /** Записать и сразу отправить. Хозяина снимает экран до запроса (lib/offline-guard). */
  submit: (visit: NewVisit, options?: { patience?: number; onSaved?: () => void }) => Promise<Submitted<VisitSent>>;
  /** Только записать: уйдёт с ближайшим проходом. */
  add: (visit: NewVisit) => Promise<boolean>;
  sync: (options?: { now?: boolean }) => Promise<{ synced: number; failed: number }>;
  /** Убрать и повторить можно только своё: на сменном телефоне Б иначе стирал визит А. */
  remove: (id: string) => Promise<void>;
  retry: (id: string) => Promise<boolean>;
}

async function read(): Promise<VisitAction[]> {
  try { const raw = await AsyncStorage.getItem(KEY); return raw ? (JSON.parse(raw) as VisitAction[]) : []; }
  catch { return []; }
}
async function write(list: VisitAction[]): Promise<boolean> {
  try { await AsyncStorage.setItem(KEY, JSON.stringify(list)); return true; }
  catch { return false; }
}

const files = (a: VisitAction) => [a.photoUri, ...(a.report?.photos.map(p => p.uri) ?? [])];

/** Прервано на полпути — снова ждёт. */
const landed = (list: VisitAction[]): VisitAction[] =>
  list.map(a => (a.status_ === "sending" || a.status_ === "syncing" ? { ...a, status_: "pending" as const } : a));

export const useVisitQueue = create<VisitQueue>((set, get) => {
  const save = (actions: VisitAction[]) => { set({ actions }); return write(actions); };
  const patch = (id: string, p: Partial<VisitAction>) => save(get().actions.map(a => (a.id === id ? { ...a, ...p } : a)));

  /** Снимки ушедших записей. Тот же файл может быть нужен записи, которая их заменила. */
  const dropFiles = (gone: VisitAction[]) => {
    const used = new Set(get().actions.flatMap(files));
    gone.flatMap(files).forEach(uri => { if (!used.has(uri)) dropPhoto(uri); });
  };

  /**
   * Вошедший сверяется перед каждым запросом, а не раз на запись: снимок висел на
   * слабой связи, А вышел, вошёл Б — и визит А записывался на Б.
   */
  const ensure = (still: () => boolean) => { if (!still()) throw OWNER_GONE; };

  const upload = (uri: string, still: () => boolean) => sendPhoto(uri, "visits", () => ensure(still));

  async function sendReport(a: VisitAction, report: VisitReport, still: () => boolean): Promise<VisitSent> {
    let photos = report.photos;
    let photoLost = false;
    for (const photo of report.photos) {
      if (photo.url || !photo.uri) continue;
      ensure(still);
      // Чек-лист важнее одного кадра: битый или пропавший снимок отчёта не держит.
      const url = await upload(photo.uri, still).catch(e => { if (e === OWNER_GONE || isRetryableError(e)) throw e; return null; });
      if (!url) photoLost = true;
      // Загруженное запоминается сразу: оборвётся связь на пятом снимке — первые
      // четыре второй раз не поедут.
      photos = photos.map(p => (p === photo ? { ...p, url: url ?? undefined } : p));
      await patch(a.id, { report: { ...report, photos } });
    }
    ensure(still);
    await submitVisitReport({
      planId: a.planId, shopId: report.shopId, checklist: report.checklist, competitorNotes: report.competitorNotes,
      photos: photos.flatMap(p => (p.url ? [p.url] : [])), recordedAt: a.createdAt,
    });
    return { photoLost };
  }

  /**
   * Визит важнее снимка: пропал файл — отметка уходит без него, а человек об этом
   * узнаёт. Но отказ сервера на сам снимок (подлог, битые данные) отметкой без
   * фото НЕ подменяется: доказательство не приняли, и решать это не телефону.
   */
  async function send(a: VisitAction, still: () => boolean): Promise<VisitSent> {
    ensure(still);
    if (a.report) return sendReport(a, a.report, still);
    const reason: [] | [NoOrderChoice] = a.noOrder ? [a.noOrder] : [];
    let url = a.photoUrl;
    let photoLost = false;
    if (a.photoUri && !url) {
      ensure(still);
      url = (await upload(a.photoUri, still)) ?? undefined;
      if (url) await patch(a.id, { photoUrl: url }); else photoLost = true;
      ensure(still);
    }
    // Время отметки — из записи: визит стоит в журнале тогда, когда был.
    if (url) await saveVisitPhoto(a.planId, url, undefined, a.createdAt, ...reason);
    else await updatePlanStatus(a.planId, a.status, a.createdAt, ...reason);
    return { photoLost };
  }

  const lane = createLane<VisitAction, VisitSent>({
    name: "visits",
    list: () => get().actions,
    idOf: a => a.id,
    about: a => String(a.planId),
    mark: async (id, { status: status_, ...rest }) => {
      if (status_ !== "sending" && status_ !== "syncing") return patch(id, { status_, ...rest });
      set({ actions: get().actions.map(a => (a.id === id ? { ...a, status_, ...rest } : a)) });
      return true;
    },
    settle: async (action, { photoLost }, seen) => {
      await lane.drop(action.id);
      if (photoLost && !seen) notify.warning(photoLostText(Boolean(action.report)));
    },
    drop: async (ids, back) => {
      const gone = get().actions.filter(a => ids.includes(a.id));
      const saved = await save(get().actions.filter(a => !ids.includes(a.id)));
      if (!back) dropFiles(gone);
      return saved;
    },
    send,
    running: syncing => set({ syncing }),
    refused: (_, why) => notify.error(tt(`Отметка визита не принята. ${why}`, `Tashrif belgisi qabul qilinmadi. ${why}`)),
  });

  async function put(visit: NewVisit, status_: SendStatus): Promise<{ id: string; saved: boolean } | null> {
    const ownerId = visit.ownerId ?? currentUserId();
    // Без хозяина — отказ: иначе визит агента А отметил бы сменщик Б.
    if (ownerId == null) return null;
    // Сразу после запуска очередь ещё читается: отметка поверх пустой памяти
    // стирала с диска всё, что копилось без связи.
    if (!get().loaded) await get().load();
    const entry: VisitAction = {
      ...visit, id: uuidv4(), createdAt: new Date().toISOString(), synced: false, ownerId, status_,
      photoUri: visit.photoUri && await keepPhoto(visit.photoUri, "visit"),
      report: visit.report && {
        ...visit.report,
        photos: await Promise.all(visit.report.photos.map(async p => ({ ...p, uri: p.uri && await keepPhoto(p.uri, "report") }))),
      },
    };
    const replaced = lane.replacedBy(entry);
    const gone = get().actions.filter(a => replaced.includes(a.id));
    // Та же отметка ещё раз — снимок и отчёт с прошлой не пропадают.
    const before = gone.find(a => a.status === entry.status);
    if (before && !entry.photoUri && !entry.photoUrl && !entry.report) {
      Object.assign(entry, { photoUri: before.photoUri, photoUrl: before.photoUrl, report: before.report, noOrder: entry.noOrder ?? before.noOrder });
    }
    const saved = await save([...get().actions.filter(a => !replaced.includes(a.id)), entry]);
    // Не легла — после перезапуска вернутся прежние, и снимки ещё понадобятся.
    if (saved) dropFiles(gone);
    return { id: entry.id, saved };
  }

  /** Чтение с диска одно: второе, вернувшееся позже, стёрло бы из памяти новую запись. */
  let reading: Promise<void> | null = null;

  return {
    actions: [],
    loaded: false,
    syncing: false,

    load: () => (get().loaded ? Promise.resolve() : (reading ??= (async () => {
      const actions = await read();
      const own = await adoptOwnerless(actions);
      set({ actions: landed(own ?? actions), loaded: true });
      if (own) await write(get().actions);
    })().finally(() => { reading = null; }))),

    settleOwnerless: async (ownerId) => {
      if (!get().loaded) await get().load();
      const actions = giveOwnerless(get().actions, ownerId);
      if (actions) await save(actions);
    },

    submit: async (visit, { patience, onSaved } = {}) => {
      const put_ = await put(visit, "sending");
      if (!put_) return { result: "lost", why: "", error: null };
      if (put_.saved) onSaved?.();
      return lane.submit(put_.id, put_.saved, patience);
    },
    add: async (visit) => (await put(visit, "pending"))?.saved ?? false,

    sync: options => get().load().then(() => lane.pass(options)),
    remove: async (id) => {
      if (isOwnedBy(get().actions.find(a => a.id === id) ?? {}, currentUserId())) await lane.drop(id);
    },
    retry: id => lane.retry(id),
  };
});

/** Снимки, которые ещё ждут отправки. */
export const queuedPhotos = () => useVisitQueue.getState().actions.flatMap(files);

export function photoLostText(report = false): string {
  return report
    ? tt("Отчёт отправлен, но не все снимки: часть пропала с телефона", "Hisobot yuborildi, lekin rasmlarning hammasi emas: bir qismi telefondan yo'qolgan")
    : tt("Снимок пропал с телефона — визит отмечен без фото", "Rasm telefondan yo'qolgan — tashrif rasmsiz belgilandi");
}
