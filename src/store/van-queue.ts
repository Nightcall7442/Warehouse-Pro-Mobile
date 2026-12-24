/**
 * Продажи с машины, которые ещё на телефоне.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * Ключ повтора жил, пока открыт экран. Ответ сервера потерялся, водитель вышел
 * и набрал продажу заново — товар списывался с машины дважды, и вечером деньги
 * за второй раз спрашивали с него. А закрой система приложение посреди отправки —
 * продажа пропадала: товар отдан, в учёте он всё ещё в кузове.
 *
 * Теперь как у заказов: сперва на телефон, потом на сервер, и один ключ на все
 * повторы (lib/send-lane). Время продажи уходит вместе с ней.
 */
import { useMemo } from "react";
import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { vanSale, type VanDayLine, type VanItem, type VanSaleDone, type VanSaleInput } from "../api";
import { tt } from "../i18n";
import { isHere } from "../lib/queue-owner";
import { createLane, type Queued, type SendStatus, type Submitted } from "../lib/send-lane";
import { uuidv4 } from "../lib/uuid";
import { useAuthStore } from "./auth";
import { notify } from "./toast";

export interface NewSale {
  vanId: number;
  shop: { id: number; name: string };
  items: VanItem[];
  method: VanSaleInput["paymentMethod"];
  paid: number;
  /** Сумма сервера, названная магазину. */
  total: number;
}

/** id — он же ключ повтора. */
export interface QueuedSale extends NewSale, Queued {
  id: string;
  status: SendStatus;
  error?: string;
}

const KEY = "pending_van_sales";

async function read(): Promise<QueuedSale[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const sales = raw ? (JSON.parse(raw) as QueuedSale[]) : [];
    return sales.map(s => (s.status === "sending" || s.status === "syncing" ? { ...s, status: "pending" as const } : s));
  } catch { return []; }
}
async function write(list: QueuedSale[]): Promise<boolean> {
  try { await AsyncStorage.setItem(KEY, JSON.stringify(list)); return true; }
  catch { return false; }
}

interface VanQueue {
  sales: QueuedSale[];
  loaded: boolean;
  load: () => Promise<void>;
  submit: (sale: NewSale, ownerId: number, options?: { patience?: number }) => Promise<Submitted<VanSaleDone>>;
  sync: (options?: { now?: boolean }) => Promise<{ synced: number; failed: number }>;
  retry: (id: string) => Promise<boolean>;
  remove: (id: string) => Promise<void>;
}

export const useVanQueue = create<VanQueue>((set, get) => {
  const save = (sales: QueuedSale[]) => { set({ sales }); return write(sales); };
  const drop = (ids: string[]) => save(get().sales.filter(s => !ids.includes(s.id)));

  const lane = createLane<QueuedSale, VanSaleDone>({
    name: "sales",
    list: () => get().sales,
    idOf: s => s.id,
    // Каждая продажа сама по себе: две подряд в один магазин — это две продажи.
    about: s => s.id,
    mark: async (id, mark) => {
      const sales = get().sales.map(s => (s.id === id ? { ...s, ...mark } : s));
      if (mark.status !== "sending" && mark.status !== "syncing") return save(sales);
      set({ sales });
      return true;
    },
    send: s => vanSale({
      vanId: s.vanId, shopId: s.shop.id, items: s.items, paymentMethod: s.method,
      paidAmount: s.paid, expectedTotal: s.total, idempotencyKey: s.id, recordedAt: s.createdAt,
    }),
    settle: s => drop([s.id]),
    drop,
    refused: (s, why) => notify.error(tt(`«${s.shop.name}»: продажа не принята. ${why}`, `«${s.shop.name}»: sotuv qabul qilinmadi. ${why}`)),
  });

  /** Чтение с диска одно: второе, вернувшееся позже, стёрло бы из памяти новую запись. */
  let reading: Promise<void> | null = null;

  return {
    sales: [],
    loaded: false,

    load: () => (get().loaded ? Promise.resolve() : (reading ??= read()
      .then(sales => { set({ sales, loaded: true }); })
      .finally(() => { reading = null; }))),

    submit: async (sale, ownerId, { patience } = {}) => {
      // Запись поверх непрочитанного диска стёрла бы продажи прошлого запуска.
      if (!get().loaded) await get().load();
      const entry: QueuedSale = { ...sale, id: uuidv4(), createdAt: new Date().toISOString(), synced: false, ownerId, status: "sending" };
      const saved = await save([...get().sales, entry]);
      return lane.submit(entry.id, saved, patience);
    },

    sync: async (options) => {
      if (!get().loaded) await get().load();
      return lane.pass(options);
    },
    retry: id => lane.retry(id),
    remove: async (id) => { await drop([id]); },
  };
});

/** Свои продажи, ещё не ушедшие с телефона. */
export function useMyQueuedSales(vanId?: number): QueuedSale[] {
  const sales = useVanQueue(s => s.sales);
  const userId = useAuthStore(s => s.user?.id);
  return useMemo(() => sales.filter(s => isHere(s, userId) && (vanId == null || s.vanId === vanId)), [sales, userId, vanId]);
}

/**
 * Что осталось в кузове на самом деле: отданное, но ещё не ушедшее на сервер,
 * продать второй раз нельзя.
 */
export function afterQueued(lines: VanDayLine[], sales: readonly NewSale[]): VanDayLine[] {
  if (sales.length === 0) return lines;
  const gone = new Map<number, number>();
  for (const { items } of sales) for (const i of items) gone.set(i.productId, (gone.get(i.productId) ?? 0) + i.quantity);
  const less = (n: number, by: number) => Math.max(0, Math.round((n - by) * 1000) / 1000);
  return lines.map(l => {
    const by = gone.get(l.productId) ?? 0;
    return by === 0 ? l : { ...l, onHand: less(l.onHand, by), sellable: less(l.sellable, by), sold: l.sold + by };
  });
}
