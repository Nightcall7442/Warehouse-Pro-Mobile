import { useCallback, useRef, useState } from "react";
import { Alert } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import type { CompleteDeliveryInput, Delivery } from "../api";
import { tt } from "../i18n";
import { errorText } from "../lib/error-text";
import { haptic } from "../lib/haptics";
import { ownerOrThrow, reportNotQueued } from "../lib/offline-guard";
import { sumText } from "../lib/order-money";
import { plural } from "../lib/plural";
import { sendAll } from "../lib/send-all";
import { whyWaiting } from "../lib/send-error";
import { uuidv4 } from "../lib/uuid";
import { useOfflineStore, type DeliveryAction, type OfflineDeliveryAction } from "../store/offline";
import { notify } from "../store/toast";

type Marked = Pick<Delivery, "id" | "orderNumber" | "shopName">;

export interface DeliveryMark {
  takeOut: (order: Marked) => Promise<boolean>;
  /** «Выехал» сразу по нескольким заказам. */
  takeAllOut: (orders: Marked[]) => Promise<void>;
  /** cash — сколько взято наличными; 0 — ничего. */
  deliver: (order: Marked, cash: number) => Promise<boolean>;
  fail: (order: Marked, reason: string) => Promise<boolean>;
  /** Полная сдача: частичная оплата, срок долга, возврат по позициям. */
  complete: (order: Marked, input: CompleteDeliveryInput, done: string) => Promise<boolean>;
  /** Какая отметка сейчас уходит — по номеру заказа. */
  busy: ReadonlyMap<number, DeliveryAction["type"]>;
}

/** Сколько курьер ждёт ответа у двери. Дальше отметка уходит без него: его ждёт следующий магазин. */
const PATIENCE_MS = 8_000;

const entryOf = (order: Marked, action: DeliveryAction, ownerId: number): OfflineDeliveryAction => ({
  id: uuidv4(), action, ownerId, orderNumber: order.orderNumber, shopName: order.shopName, createdAt: new Date().toISOString(), synced: false,
});

const lostMark = () => reportNotQueued(tt("Отметка", "Belgi"));

/**
 * Отметки курьера — одни на весь рейс и на сдачу заказа.
 *
 *  • Сначала на телефон, потом на сервер (store/offline): товар отдан и деньги
 *    взяты — запись об этом не пропадёт, что бы ни случилось со связью.
 *  • Курьер — до запроса: ответ 401 обнуляет вошедшего раньше, чем отметка
 *    дойдёт до очереди (lib/offline-guard).
 *  • Второе касание, пока идёт первое, не считается.
 *  • true — отметка на сервере или на телефоне; false — её нет нигде, и человеку
 *    сказано почему. Списки после отправки перечитывает AutoSync.
 */
export function useDeliveryMark(): DeliveryMark {
  const qc = useQueryClient();
  const running = useRef(new Map<number, DeliveryAction["type"]>());
  const [busy, setBusy] = useState<ReadonlyMap<number, DeliveryAction["type"]>>(() => new Map());

  const send = useCallback(async (order: Marked, action: DeliveryAction, say: () => void): Promise<boolean> => {
    if (running.current.has(order.id)) return false;
    let ownerId: number;
    try { ownerId = ownerOrThrow(); }
    catch (e) { haptic("error"); notify.error(errorText(e)); return false; }

    running.current.set(order.id, action.type);
    setBusy(new Map(running.current));
    try {
      const outcome = await useOfflineStore.getState().submitDelivery(entryOf(order, action, ownerId), { patience: PATIENCE_MS });
      if (outcome.result === "sent") {
        haptic("success");
        say();
        return true;
      }
      if (outcome.result === "waiting") {
        const why = whyWaiting(outcome.failure, outcome.why);
        notify.info(tt(`${why} — отметка сохранена и уйдёт сама`, `${why} — belgi saqlandi, o'zi yuboriladi`));
        return true;
      }
      if (outcome.result === "lost") { lostMark(); return false; }
      haptic("error");
      // Отказ почти всегда значит, что заказ уже не тот, что на экране: его
      // отменили или отдали другому.
      void qc.invalidateQueries({ queryKey: ["myDeliveries"] });
      void qc.invalidateQueries({ queryKey: ["order"] });
      // Товар уже отдан, деньги взяты: такое закрывают рукой, а не ловят глазами.
      if (action.type === "markOutForDelivery") notify.error(outcome.why);
      else Alert.alert(tt("Отметка не принята", "Belgi qabul qilinmadi"), outcome.why);
      return false;
    } finally {
      running.current.delete(order.id);
      setBusy(new Map(running.current));
    }
  }, [qc]);

  const takeOut = useCallback((order: Marked) => send(order, { type: "markOutForDelivery", orderId: order.id },
    () => notify.success(tt("Взято в доставку!", "Yetkazishga olindi!"))), [send]);

  const deliver = useCallback((order: Marked, cash: number) => send(order, { type: "markDelivered", orderId: order.id, cashAmount: cash > 0 ? sumText(cash) : undefined },
    () => notify.success(tt("Доставлено!", "Yetkazildi!"))), [send]);

  const fail = useCallback((order: Marked, reason: string) => send(order, { type: "markFailed", orderId: order.id, reason },
    () => notify.warning(tt("Отмечено как недоставлено", "Yetkazilmadi deb belgilandi"))), [send]);

  const complete = useCallback((order: Marked, input: CompleteDeliveryInput, done: string) => send(order, { type: "completeDelivery", input },
    () => notify.success(done)), [send]);

  /*
    Все разом на телефон, а уходят по одной уже сами. Раньше курьер стоял у
    склада, пока тридцать отметок по очереди ждали ответа сервера.
  */
  const takeAllOut = useCallback(async (orders: Marked[]) => {
    let ownerId: number;
    try { ownerId = ownerOrThrow(); }
    catch (e) { haptic("error"); notify.error(errorText(e)); return; }
    let lost = false;
    for (const order of orders) {
      const saved = await useOfflineStore.getState().addDeliveryAction(entryOf(order, { type: "markOutForDelivery", orderId: order.id }, ownerId));
      lost ||= !saved;
    }
    void sendAll({ now: true });
    if (lost) { lostMark(); return; }
    haptic("success");
    const n = orders.length;
    notify.success(tt(`Выехал по ${n} ${plural(n, "точке", "точкам", "точкам")}`, `${n} ta nuqta bo'yicha yo'lga chiqdingiz`));
  }, []);

  return { takeOut, takeAllOut, deliver, fail, complete, busy };
}
