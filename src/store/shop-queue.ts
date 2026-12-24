/**
 * Магазины, заведённые без связи.
 *
 * Новая точка ложится сюда с временным отрицательным id, сразу видна в списке и
 * в выборе магазина для заказа, а уходит первой — и только потом её заказы, уже
 * с настоящим id. Как уходит — в lib/send-lane.
 */
import { useMemo } from "react";
import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuthStore } from "./auth";
import { isLocalShopId, useOfflineStore } from "./offline";
import { createShop, type CreateShopInput, type Shop } from "../api";
import { tt } from "../i18n";
import { dropPhoto, keepPhoto, photoNow } from "../lib/keep-photo";
import { isHere } from "../lib/queue-owner";
import { isRetryableError } from "../lib/send-error";
import { createLane, OWNER_GONE, type Queued, type SendStatus, type Submitted } from "../lib/send-lane";
import { sendPhoto } from "../lib/send-photo";
import { notify } from "./toast";

export interface PendingShop extends Queued {
  /** Временный id, отрицательный (isLocalShopId). */
  localId: number;
  /** Анкета с ключом попытки экрана — одним на все повторы. */
  input: CreateShopInput & { idempotencyKey: string };
  /** Файл снимка; грузится при отправке. */
  photoUri?: string;
  status_?: SendStatus;
  error?: string;
}

/** photoLost — снимок пропал или не принят: магазин создан без него. */
export interface ShopSent { id: number; photoLost: boolean }

const KEY = "pending_shops";

async function read(): Promise<PendingShop[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const shops = raw ? (JSON.parse(raw) as PendingShop[]) : [];
    return shops.map(s => (s.status_ === "sending" || s.status_ === "syncing" ? { ...s, status_: "pending" as const } : s));
  } catch { return []; }
}
async function write(list: PendingShop[]): Promise<boolean> {
  try { await AsyncStorage.setItem(KEY, JSON.stringify(list)); return true; }
  catch { return false; }
}

interface ShopQueue {
  shops: PendingShop[];
  loaded: boolean;
  syncing: boolean;
  load: () => Promise<void>;
  /**
   * Записать и сразу отправить. Хозяина снимает экран до запроса: ответ 401
   * обнуляет вошедшего раньше, чем запись дойдёт до диска.
   */
  submit: (input: PendingShop["input"], photoUri: string | undefined, ownerId: number | undefined, options?: { patience?: number; onSaved?: () => void }) => Promise<Submitted<ShopSent>>;
  /** Только записать; возвращает, легла ли запись на диск. */
  add: (input: PendingShop["input"], photoUri: string | undefined, ownerId: number | undefined) => Promise<boolean>;
  sync: (options?: { now?: boolean }) => Promise<{ synced: number; failed: number }>;
  /** Убрать магазин — вместе с заказами на него: без магазина они не уйдут никогда. */
  remove: (localId: number) => Promise<void>;
  /** Отвергнутый сервером — ещё раз (причину могли исправить в офисе), следом его заказы. */
  retry: (localId: number) => Promise<void>;
}

export const useShopQueue = create<ShopQueue>((set, get) => {
  const save = (shops: PendingShop[]) => { set({ shops }); return write(shops); };
  const patch = (localId: number, p: Partial<PendingShop>) => save(get().shops.map(s => (s.localId === localId ? { ...s, ...p } : s)));

  /**
   * Ссылка на снимок. Пропал файл или сервер отверг снимок — магазин уходит без
   * него: его ждут заказы, а фото доснимут. Нет связи — наверх, повторим.
   */
  async function photoUrlOf(s: PendingShop): Promise<{ url?: string; lost: boolean }> {
    if (s.input.photoUrl || !s.photoUri) return { url: s.input.photoUrl, lost: false };
    try {
      const url = await sendPhoto(s.photoUri, "shops");
      return url ? { url, lost: false } : { lost: true };
    } catch (e) {
      if (isRetryableError(e)) throw e;
      return { lost: true };
    }
  }

  const lane = createLane<PendingShop, ShopSent>({
    name: "shops",
    list: () => get().shops,
    idOf: s => String(s.localId),
    about: s => String(s.localId),
    mark: async (id, { status: status_, ...rest }) => {
      if (status_ !== "sending" && status_ !== "syncing") return patch(Number(id), { status_, ...rest });
      set({ shops: get().shops.map(s => (s.localId === Number(id) ? { ...s, status_, ...rest } : s)) });
      return true;
    },
    send: async (s, still) => {
      const photo = await photoUrlOf(s);
      // Загруженное запоминается сразу: сорвётся создание — снимок второй раз по
      // слабой связи не поедет.
      if (photo.url && photo.url !== s.input.photoUrl) await patch(s.localId, { input: { ...s.input, photoUrl: photo.url } });
      if (!still()) throw OWNER_GONE;
      const { id } = await createShop({ ...s.input, photoUrl: photo.url });
      return { id, photoLost: photo.lost };
    },
    settle: async (s, { id, photoLost }, seen) => {
      // Сначала заказы получают настоящий id, потом запись уходит: оборвись всё
      // здесь — повтор с тем же ключом вернёт тот же магазин.
      await useOfflineStore.getState().remapShopId(s.localId, id);
      await lane.drop(String(s.localId));
      if (photoLost && !seen) notify.warning(tt(`«${s.input.name}»: фото не сохранилось — магазин создан без фото`, `«${s.input.name}»: rasm saqlanmadi — do'kon rasmsiz yaratildi`));
    },
    drop: async (ids, back) => {
      const gone = get().shops.filter(s => ids.includes(String(s.localId)));
      const saved = await save(get().shops.filter(s => !ids.includes(String(s.localId))));
      if (!back) gone.forEach(s => dropPhoto(s.photoUri));
      return saved;
    },
    running: syncing => set({ syncing }),
    refused: (s, why) => notify.error(tt(`«${s.input.name}»: магазин не принят. ${why}`, `«${s.input.name}»: do'kon qabul qilinmadi. ${why}`)),
  });

  async function put(input: PendingShop["input"], photoUri: string | undefined, ownerId: number | undefined, status_: SendStatus): Promise<{ id: string; saved: boolean; again: boolean } | null> {
    if (ownerId == null) return null;
    // Запись поверх непрочитанного диска стёрла бы магазины прошлого запуска.
    if (!get().loaded) await get().load();
    // Тот же ключ — та же попытка: заменяем, а не заводим вторую карточку.
    const same = get().shops.find(s => s.input.idempotencyKey === input.idempotencyKey);
    let localId = same?.localId ?? -Date.now();
    while (!same && get().shops.some(s => s.localId === localId)) localId--;
    const entry: PendingShop = {
      localId, input, ownerId, synced: false, status_,
      photoUri: photoUri && await keepPhoto(photoUri, "shop"),
      createdAt: same?.createdAt ?? new Date().toISOString(),
    };
    // iPhone после обновления отдаёт тот же снимок по другому пути — это не «другой снимок».
    if (same?.photoUri && photoNow(same.photoUri) !== entry.photoUri) dropPhoto(same.photoUri);
    const saved = await save([...get().shops.filter(s => s.localId !== localId), entry]);
    return { id: String(localId), saved, again: same !== undefined };
  }

  /** Чтение с диска одно: второе, вернувшееся позже, стёрло бы из памяти новую запись. */
  let reading: Promise<void> | null = null;

  return {
    shops: [],
    loaded: false,
    syncing: false,

    load: () => (get().loaded ? Promise.resolve() : (reading ??= read()
      .then(shops => { set({ shops, loaded: true }); })
      .finally(() => { reading = null; }))),

    submit: async (input, photoUri, ownerId, { patience, onSaved } = {}) => {
      const entry = await put(input, photoUri, ownerId, "sending");
      if (!entry) return { result: "lost", why: "", error: null };
      if (entry.saved) onSaved?.();
      return lane.submit(entry.id, entry.saved, patience, entry.again);
    },
    add: async (input, photoUri, ownerId) => (await put(input, photoUri, ownerId, "pending"))?.saved ?? false,

    sync: async (options) => {
      // Проход может прийти раньше чтения с диска (холодный старт) — тогда заказы
      // на новый магазин ждали бы следующего повода.
      if (!get().loaded) await get().load();
      return lane.pass(options);
    },

    remove: async (localId) => {
      await lane.drop(String(localId));
      const offline = useOfflineStore.getState();
      for (const o of offline.orders.filter(o => o.input.shopId === localId)) await offline.remove(o.id);
    },

    retry: async (localId) => {
      if (await lane.retry(String(localId))) await useOfflineStore.getState().syncAll({ now: true });
    },
  };
});

/**
 * Свои неотправленные магазины (телефон бывает общим — чужие не показываем).
 * Без хозяина — не свой ни для кого (isHere).
 */
export function useMyPendingShops(): PendingShop[] {
  const shops = useShopQueue(s => s.shops);
  const userId = useAuthStore(s => s.user?.id);
  return useMemo(() => shops.filter(s => isHere(s, userId)), [shops, userId]);
}

/** Сервер отказал по существу — сам магазин не уйдёт. */
export function isRejectedShop(s: PendingShop): boolean {
  return s.status_ === "failed" && s.retryable === false;
}

/**
 * Новые магазины в виде обычных — для выбора магазина в заказе.
 * Отвергнутые не предлагаются: заказ на них встал бы намертво.
 */
export function usePendingShops(): Shop[] {
  const mine = useMyPendingShops();
  return useMemo(() => mine.filter(s => !isRejectedShop(s)).map(s => ({
    id: s.localId, name: s.input.name, ownerName: s.input.ownerName, phone: s.input.phone,
    city: s.input.city, district: s.input.district, address: s.input.address,
  })), [mine]);
}

/**
 * Что держит заказ из очереди: null — ничего (магазин настоящий);
 * «waiting» — магазин ещё не ушёл; «blocked» — магазин отвергнут или пропал,
 * и заказ сам не уйдёт.
 *
 * loaded — прочитана ли очередь магазинов с диска. На холодном старте она
 * читается позже экрана, и пустой список значил «пропал»: у всех заказов на
 * новые точки стояло «не уйдёт» с кнопкой «Удалить», и агент удалял рабочий
 * заказ. Пока не прочитано — ждёт.
 */
export function orderShopWait(shopId: number, shops: PendingShop[], loaded: boolean): null | "waiting" | "blocked" {
  if (!isLocalShopId(shopId)) return null;
  if (!loaded) return "waiting";
  const s = shops.find(x => x.localId === shopId);
  return s && !isRejectedShop(s) ? "waiting" : "blocked";
}
