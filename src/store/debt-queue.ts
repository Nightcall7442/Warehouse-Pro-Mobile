/**
 * Оплаты по долгам, которые ещё на телефоне.
 *
 * Деньги берут в магазине, а связи там нет: записать их было негде, и агент
 * держал сумму в голове до вечера. Порядок тот же, что у продаж с машины:
 * сперва на телефон, потом на сервер, один ключ на все повторы, время — своё.
 */
import { useMemo } from "react";
import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { recordPartialPayment, type PayWay } from "../api";
import { tt } from "../i18n";
import { sumText } from "../lib/order-money";
import { isHere } from "../lib/queue-owner";
import { createLane, type Queued, type SendStatus, type Submitted } from "../lib/send-lane";
import { uuidv4 } from "../lib/uuid";
import { useAuthStore } from "./auth";
import { notify } from "./toast";

export interface NewPayment {
  shop: { id: number; name: string };
  order: { id: number; number: string };
  amount: number;
  method: PayWay;
}

/** id — он же ключ повтора. */
export interface QueuedPayment extends NewPayment, Queued {
  id: string;
  status: SendStatus;
  error?: string;
}

const KEY = "pending_debt_payments";

async function read(): Promise<QueuedPayment[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as QueuedPayment[]) : [];
    return list.map(p => (p.status === "sending" || p.status === "syncing" ? { ...p, status: "pending" as const } : p));
  } catch { return []; }
}
async function write(list: QueuedPayment[]): Promise<boolean> {
  try { await AsyncStorage.setItem(KEY, JSON.stringify(list)); return true; }
  catch { return false; }
}

interface DebtQueue {
  payments: QueuedPayment[];
  loaded: boolean;
  load: () => Promise<void>;
  /** Одна сумма, разложенная по заказам: каждая часть — свой платёж и уходит сама по себе. */
  submit: (parts: readonly NewPayment[], ownerId: number, options?: { patience?: number }) => Promise<Submitted<{ success: boolean }>[]>;
  sync: (options?: { now?: boolean }) => Promise<{ synced: number; failed: number }>;
  retry: (id: string) => Promise<boolean>;
  remove: (id: string) => Promise<void>;
}

export const useDebtQueue = create<DebtQueue>((set, get) => {
  const save = (payments: QueuedPayment[]) => { set({ payments }); return write(payments); };
  const drop = (ids: string[]) => save(get().payments.filter(p => !ids.includes(p.id)));

  const lane = createLane<QueuedPayment, { success: boolean }>({
    name: "payments",
    list: () => get().payments,
    idOf: p => p.id,
    // Две оплаты по одному заказу — это две оплаты.
    about: p => p.id,
    mark: async (id, mark) => {
      const payments = get().payments.map(p => (p.id === id ? { ...p, ...mark } : p));
      if (mark.status !== "sending" && mark.status !== "syncing") return save(payments);
      set({ payments });
      return true;
    },
    send: p => recordPartialPayment({ orderId: p.order.id, paidAmount: sumText(p.amount), method: p.method, idempotencyKey: p.id, recordedAt: p.createdAt }),
    settle: p => drop([p.id]),
    drop,
    refused: (p, why) => notify.error(tt(`«${p.shop.name}», ${p.order.number}: оплата не принята. ${why}`, `«${p.shop.name}», ${p.order.number}: to'lov qabul qilinmadi. ${why}`)),
  });

  /** Чтение с диска одно: второе, вернувшееся позже, стёрло бы из памяти новую запись. */
  let reading: Promise<void> | null = null;

  return {
    payments: [],
    loaded: false,

    load: () => (get().loaded ? Promise.resolve() : (reading ??= read()
      .then(payments => { set({ payments, loaded: true }); })
      .finally(() => { reading = null; }))),

    submit: async (parts, ownerId, { patience } = {}) => {
      // Запись поверх непрочитанного диска стёрла бы оплаты прошлого запуска.
      if (!get().loaded) await get().load();
      const createdAt = new Date().toISOString();
      const entries = parts.map((part): QueuedPayment => ({ ...part, id: uuidv4(), createdAt, synced: false, ownerId, status: "sending" }));
      const saved = await save([...get().payments, ...entries]);
      return Promise.all(entries.map(e => lane.submit(e.id, saved, patience)));
    },

    sync: async (options) => {
      if (!get().loaded) await get().load();
      return lane.pass(options);
    },
    retry: id => lane.retry(id),
    remove: async (id) => { await drop([id]); },
  };
});

/** Свои оплаты, ещё не ушедшие с телефона. */
export function useMyQueuedPayments(): QueuedPayment[] {
  const payments = useDebtQueue(s => s.payments);
  const userId = useAuthStore(s => s.user?.id);
  return useMemo(() => payments.filter(p => isHere(p, userId)), [payments, userId]);
}
