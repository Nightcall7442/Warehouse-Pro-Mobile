import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { useAuthStore } from "./auth";
import { errorText } from "../lib/error-text";
import { deliveryActionOrderId, isOwnedBy, isRetryableError, shouldAutoSync, useOfflineStore, uuidv4 } from "./offline";
import { saveDeliveryProof, uploadFile, type DeliverySignature } from "../api";
import { notify } from "./toast";
import { tt } from "../i18n";

/*
  Очередь подтверждений вручения: фото, подпись, кто принял.

  ── Почему своя очередь, а не место в очереди отметок ─────────────────────

  Отметки курьера (store/offline) уходят по одной: «Доставлено» с наличными
  за «Доставлено» с наличными. Снимок — это загрузка на минуту по сельскому
  3G, и в общей очереди он держал бы за собой деньги следующих точек. Здесь
  подтверждения идут своим ходом, а отметки — своим.

  ── Порядок ────────────────────────────────────────────────────────────────

  Подтверждение сервер принимает только у доставленного заказа. Пока
  «Доставлено» по этому заказу лежит в очереди отметок, подтверждение ждёт:
  ушло бы раньше — получило бы отказ по существу и красную строку навсегда.

  ── Повтор без дублей ──────────────────────────────────────────────────────

  У ручки нет своего ключа идемпотентности, зато она принимает повтор по
  содержанию: то же фото второй раз не кладёт, подпись и имя не переписывает.
  Поэтому ключ здесь — сами части записи. Загруженный снимок запоминается
  адресом в записи (в памяти и на диске) ДО вызова ручки, каждая принятая
  часть помечается сразу. Пропал ответ — повтор шлёт тот же адрес, и сервер
  его узнаёт; второй загрузки того же кадра (с новым именем в хранилище) нет.

  Адрес в виде data-URL (у организации нет хранилища, сервер вернул снимок
  как есть) на диск не пишется: AsyncStorage на Android держит единицы
  мегабайт, а такой адрес весит сотни килобайт. Он живёт в памяти до конца
  прохода; после перезапуска снимок просто готовится заново.

  ── Снимок ─────────────────────────────────────────────────────────────────

  Кадр камеры копируется в documentDirectory при постановке в очередь: кэш
  камеры система чистит сама, когда место кончается, и снимок пропадал бы
  раньше, чем появилась связь. Копия удаляется, когда подтверждение ушло или
  запись убрали.

  ── Хозяин ─────────────────────────────────────────────────────────────────

  Запись без хозяина сюда не попадает (add отказывает), а записей прежних
  сборок у этой очереди нет — поэтому и раздачи «ничьих» (settleOwnerless)
  нет: раздавать некого.
*/

export interface ProofPhoto {
  /** Своя копия снимка в documentDirectory (или исходный файл, если копия не удалась). */
  uri: string;
  /** Снимок уже в хранилище: этот адрес и уйдёт в ручку — и при повторе тоже. */
  url?: string;
  /** Ручка приняла этот снимок. */
  sent?: boolean;
  /** Файла на телефоне больше нет: подтверждение ушло без этого снимка. */
  lost?: boolean;
}

export interface ProofEntry {
  id: string;
  orderId: number;
  /** Номер заказа и магазин — снятые при постановке: заказа в списке к отправке уже нет. */
  orderNumber?: string;
  shopName?: string | null;
  photos: ProofPhoto[];
  signature?: DeliverySignature;
  recipientName?: string;
  /** Подпись и имя приняты ручкой. */
  detailsSent?: boolean;
  createdAt: string;
  ownerId?: number;
  synced: boolean;
  /** waiting — «Доставлено» по заказу ещё в очереди отметок. */
  status?: "pending" | "waiting" | "syncing" | "failed";
  error?: string;
  retryable?: boolean;
}

const KEY = "pending_delivery_proofs";

async function read(): Promise<ProofEntry[]> {
  try { const raw = await AsyncStorage.getItem(KEY); return raw ? (JSON.parse(raw) as ProofEntry[]) : []; }
  catch { return []; }
}

/** На диск — только неотправленное и без data-URL (см. шапку). */
async function write(list: ProofEntry[]): Promise<boolean> {
  const slim = list
    .filter(e => !e.synced)
    .map(e => ({ ...e, photos: e.photos.map(p => (p.url?.startsWith("data:") ? { ...p, url: undefined } : p)) }));
  try { await AsyncStorage.setItem(KEY, JSON.stringify(slim)); return true; }
  catch {
    notify.error(tt("Не удалось сохранить подтверждение на телефон — освободите место", "Tasdiqni telefonga saqlab bo'lmadi — joy bo'shating"));
    return false;
  }
}

async function keepPhoto(uri: string): Promise<string> {
  const dir = FileSystem.documentDirectory;
  if (!dir) return uri;
  const to = `${dir}proof-${uuidv4()}.jpg`;
  try { await FileSystem.copyAsync({ from: uri, to }); return to; }
  catch { return uri; }
}

/** Удаляется только своя копия: чужой файл (кэш камеры) не наш. */
function dropPhotos(e: ProofEntry | undefined): void {
  const dir = FileSystem.documentDirectory;
  for (const p of e?.photos ?? []) {
    if (dir && p.uri.startsWith(dir)) FileSystem.deleteAsync(p.uri, { idempotent: true }).catch(() => {});
  }
}

/** Отметка «Доставлено» по заказу ещё не ушла — подтверждению рано. */
export function waitsForDelivery(e: Pick<ProofEntry, "orderId" | "ownerId">): boolean {
  return useOfflineStore.getState().deliveryActions.some(a =>
    !a.synced && a.ownerId === e.ownerId && deliveryActionOrderId(a.action) === e.orderId &&
    (a.action.type === "markDelivered" || a.action.type === "completeDelivery"));
}

const OWNER_GONE = new Error("owner gone");
function ensure(still: () => boolean): void {
  if (!still()) throw OWNER_GONE;
}

interface ProofQueue {
  entries: ProofEntry[];
  loaded: boolean;
  syncing: boolean;
  load: () => Promise<void>;
  /** Ставит подтверждение в очередь. Возвращает, дошло ли оно до диска. */
  add: (p: {
    orderId: number; orderNumber?: string; shopName?: string | null;
    photoUris: string[]; signature?: DeliverySignature; recipientName?: string; ownerId?: number;
  }) => Promise<boolean>;
  sync: () => Promise<{ synced: number; failed: number }>;
  remove: (id: string) => Promise<void>;
  retry: (id: string) => Promise<void>;
}

/** Часть записи принята — в память и на диск сразу, до следующего запроса. */
async function patch(id: string, change: (e: ProofEntry) => ProofEntry): Promise<void> {
  const entries = useProofQueue.getState().entries.map(e => (e.id === id ? change(e) : e));
  useProofQueue.setState({ entries });
  await write(entries);
}

const setPhoto = (i: number, p: Partial<ProofPhoto>) => (e: ProofEntry): ProofEntry =>
  ({ ...e, photos: e.photos.map((x, j) => (j === i ? { ...x, ...p } : x)) });

/**
 * Отправить одну запись. Возвращает предупреждение, если снимок пропал.
 *
 * Первый принятый запрос несёт и подпись с именем — так подтверждение
 * складывается за один заход, когда снимок один. Без снимков — один запрос
 * с подписью и именем.
 */
async function send(entry: ProofEntry, still: () => boolean): Promise<string | undefined> {
  let details = !entry.detailsSent && (entry.signature || entry.recipientName)
    ? { signature: entry.signature, recipientName: entry.recipientName }
    : null;
  let warning: string | undefined;
  for (let i = 0; i < entry.photos.length; i++) {
    // Свежее состояние: адрес мог записать прошлый, оборванный проход.
    const photo = useProofQueue.getState().entries.find(e => e.id === entry.id)?.photos[i] ?? entry.photos[i];
    if (photo.sent) continue;
    let url = photo.url;
    if (!url) {
      let dataUrl: string;
      try {
        // require, а не импорт сверху: очередь читают экраны, а нативного
        // модуля обработки снимков в их тестах нет (так же в shop-queue).
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { preparePhoto } = require("../lib/prepare-photo") as typeof import("../lib/prepare-photo");
        ({ dataUrl } = await preparePhoto(photo.uri));
      } catch {
        await patch(entry.id, setPhoto(i, { sent: true, lost: true }));
        warning = tt("Снимок пропал с телефона — подтверждение ушло без него", "Rasm telefondan yo'qolgan — tasdiq usiz ketdi");
        continue;
      }
      ensure(still);
      url = await uploadFile(dataUrl, "deliveries");
      // Адрес — в запись ДО вызова ручки: см. «Повтор без дублей».
      await patch(entry.id, setPhoto(i, { url }));
    }
    ensure(still);
    await saveDeliveryProof({ orderId: entry.orderId, photo: url, ...details });
    const withDetails = details !== null;
    await patch(entry.id, e => ({ ...setPhoto(i, { sent: true })(e), ...(withDetails ? { detailsSent: true } : null) }));
    details = null;
  }
  if (details) {
    ensure(still);
    await saveDeliveryProof({ orderId: entry.orderId, ...details });
    await patch(entry.id, e => ({ ...e, detailsSent: true }));
  }
  return warning;
}

export const useProofQueue = create<ProofQueue>((set, get) => ({
  entries: [],
  loaded: false,
  syncing: false,

  load: async () => {
    const entries = await read();
    // Прочитанное — поверх того, что успели добавить до чтения (экран открыт раньше загрузки).
    const added = get().entries.filter(e => !entries.some(x => x.id === e.id));
    set({ entries: [...entries, ...added], loaded: true });
  },

  add: async ({ photoUris, ownerId: given, ...rest }) => {
    // Хозяин — снятый экраном до запроса или вошедший; никого — отказ (правило всех очередей).
    const ownerId = given ?? useAuthStore.getState().user?.id;
    if (ownerId == null) return false;
    if (photoUris.length === 0 && !rest.signature && !rest.recipientName?.trim()) return true;
    const photos = await Promise.all(photoUris.map(async uri => ({ uri: await keepPhoto(uri) })));
    // Не прочитанная ещё очередь в памяти пуста: запись поверх стёрла бы диск.
    if (!get().loaded) await get().load();
    const entry: ProofEntry = {
      ...rest,
      recipientName: rest.recipientName?.trim() || undefined,
      id: uuidv4(), photos, createdAt: new Date().toISOString(), synced: false, ownerId, status: "pending",
    };
    const entries = [...get().entries, entry];
    set({ entries });
    return write(entries);
  },

  sync: async () => {
    if (get().syncing) return { synced: 0, failed: 0 };
    // Очередь отметок не прочитана — не знаем, ушло ли «Доставлено»: ждём.
    if (!get().loaded || !useOfflineStore.getState().loaded) return { synced: 0, failed: 0 };
    set({ syncing: true });
    try {
      const userId = useAuthStore.getState().user?.id;
      const still = () => useAuthStore.getState().user?.id === userId;
      const pending = get().entries.filter(e => shouldAutoSync(e, userId)).sort((x, y) => x.createdAt.localeCompare(y.createdAt));
      if (pending.length === 0) return { synced: 0, failed: 0 };

      let synced = 0, failed = 0, networkDown = false;
      const outcome = new Map<string, Partial<ProofEntry>>();
      const warnings = new Set<string>();
      for (const e of pending) {
        if (networkDown) { outcome.set(e.id, { status: "pending" }); continue; }
        if (waitsForDelivery(e)) { outcome.set(e.id, { status: "waiting" }); continue; }
        try {
          const warning = await send(e, still);
          if (warning) warnings.add(warning);
          synced++;
          outcome.set(e.id, { synced: true, status: "pending", error: undefined });
        } catch (err) {
          if (err === OWNER_GONE) { outcome.set(e.id, { status: "pending" }); continue; }
          failed++;
          const retryable = isRetryableError(err);
          outcome.set(e.id, { status: "failed", error: errorText(err), retryable });
          if (retryable) networkDown = true;
        }
      }
      // Свежее состояние, а не срез начала прохода: в нём адреса снимков,
      // записанные по ходу (patch), и подтверждения, добавленные за проход.
      const latest = get().entries.map(e => (outcome.has(e.id) ? { ...e, ...outcome.get(e.id) } : e));
      latest.filter(e => e.synced).forEach(dropPhotos);
      const merged = latest.filter(e => !e.synced);
      set({ entries: merged });
      await write(merged);
      warnings.forEach(w => notify.warning(w));
      return { synced, failed };
    } finally {
      set({ syncing: false });
    }
  },

  remove: async (id) => {
    const gone = get().entries.find(e => e.id === id);
    // Убрать можно только своё — как у отметок курьера.
    if (!gone || !isOwnedBy(gone, useAuthStore.getState().user?.id)) return;
    const entries = get().entries.filter(e => e.id !== id);
    set({ entries });
    await write(entries);
    dropPhotos(gone);
  },

  retry: async (id) => {
    const e = get().entries.find(x => x.id === id);
    if (!e || !isOwnedBy(e, useAuthStore.getState().user?.id)) return;
    const entries = get().entries.map(x => (x.id === id ? { ...x, retryable: undefined, status: "pending" as const, error: undefined } : x));
    set({ entries });
    await write(entries);
    void get().sync();
  },
}));
