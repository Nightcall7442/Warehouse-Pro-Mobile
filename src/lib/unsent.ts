/**
 * Своё, что ещё на телефоне: сколько и что с ним.
 *
 * Полоса наверху, список «Не отправлено» и вопрос при выходе считали каждый
 * по-своему: отвергнутый сервером заказ «ожидал отправки» неделями.
 */
import { useMemo } from "react";
import { tt } from "../i18n";
import { useAuthStore } from "../store/auth";
import { useDebtQueue, type QueuedPayment } from "../store/debt-queue";
import { useOfflineStore, type OfflineDeliveryAction, type OfflineOrder } from "../store/offline";
import { orderShopWait, useShopQueue, type PendingShop } from "../store/shop-queue";
import { useVanQueue, type QueuedSale } from "../store/van-queue";
import { useVisitQueue, type VisitAction } from "../store/visit-queue";
import { plural } from "./plural";
import { currentUserId, isHere } from "./queue-owner";
import { waitingText, type Failure } from "./send-error";
import type { SendStatus } from "./send-lane";

interface Entry {
  synced: boolean; ownerId?: number; retryable?: boolean; failure?: Failure; error?: string;
  /** У визита status занят состоянием самого визита, отправка — в status_. */
  status?: string; status_?: SendStatus;
}

const statusOf = (e: Entry) => e.status_ ?? e.status;

export interface SendNote {
  text: string;
  /** Сервер не принял: сама не уйдёт. */
  refused: boolean;
  /** Можно убрать: отказ бывает и навсегда, хотя повторяем мы его сами. */
  droppable: boolean;
}

/** Что сказать о записи: словами, а не «Сервер отклонил» на каждый обрыв связи. */
export function sendNote(e: Entry): SendNote {
  if (statusOf(e) !== "failed") return { text: waitingText(undefined), refused: false, droppable: false };
  if (e.retryable === false) return { text: e.error || tt("Сервер отклонил", "Server rad etdi"), refused: true, droppable: true };
  if (e.failure !== "denied") return { text: waitingText(e.failure), refused: false, droppable: false };
  return { text: [e.error, tt("Попробуем ещё раз сами.", "O'zimiz qayta urinamiz.")].filter(Boolean).join(" "), refused: false, droppable: true };
}

export interface Unsent {
  orders: number;
  actions: number;
  visits: number;
  shops: number;
  /** Продажи с машины. */
  sales: number;
  /** Собранные долги. */
  payments: number;
  /** Всего уйдёт само. */
  total: number;
  /** Сервер не принял: решать человеку. */
  refused: number;
}

interface Queues { orders: OfflineOrder[]; actions: OfflineDeliveryAction[]; visits: VisitAction[]; shops: PendingShop[]; shopsLoaded: boolean; sales: QueuedSale[]; payments: QueuedPayment[] }

function count(userId: number | undefined, { orders, actions, visits, shops, shopsLoaded, sales, payments }: Queues): Unsent {
  let refused = 0;
  const waiting = <T extends Entry>(list: T[], stuck?: (e: T) => boolean) => list.filter(e => {
    if (!isHere(e, userId)) return false;
    if (e.retryable !== false && !stuck?.(e)) return true;
    refused++;
    return false;
  }).length;
  const n = {
    // Заказ на магазин, который сервер не принял, не уйдёт никогда.
    orders: waiting(orders, o => orderShopWait(o.input.shopId, shops, shopsLoaded) === "blocked"),
    actions: waiting(actions), visits: waiting(visits), shops: waiting(shops), sales: waiting(sales), payments: waiting(payments),
  };
  return { ...n, total: n.orders + n.actions + n.visits + n.shops + n.sales + n.payments, refused };
}

export function useUnsent(): Unsent {
  const userId = useAuthStore(s => s.user?.id);
  const orders = useOfflineStore(s => s.orders);
  const actions = useOfflineStore(s => s.deliveryActions);
  const visits = useVisitQueue(s => s.actions);
  const shops = useShopQueue(s => s.shops);
  const shopsLoaded = useShopQueue(s => s.loaded);
  const sales = useVanQueue(s => s.sales);
  const payments = useDebtQueue(s => s.payments);
  return useMemo(() => count(userId, { orders, actions, visits, shops, shopsLoaded, sales, payments }), [userId, orders, actions, visits, shops, shopsLoaded, sales, payments]);
}

export function unsentNow(): Unsent {
  const { orders, deliveryActions } = useOfflineStore.getState();
  const { shops, loaded } = useShopQueue.getState();
  return count(currentUserId(), {
    orders, actions: deliveryActions, visits: useVisitQueue.getState().actions, shops, shopsLoaded: loaded,
    sales: useVanQueue.getState().sales, payments: useDebtQueue.getState().payments,
  });
}

/** «2 заказа, 1 отметка доставки и 1 визит». По-узбекски число слово не склоняет. */
export function unsentWords({ orders, actions, visits, shops, sales, payments }: Unsent): string {
  const parts = [
    orders > 0 && tt(`${orders} ${plural(orders, "заказ", "заказа", "заказов")}`, `${orders} ta buyurtma`),
    actions > 0 && tt(`${actions} ${plural(actions, "отметка", "отметки", "отметок")} доставки`, `${actions} ta yetkazish belgisi`),
    sales > 0 && tt(`${sales} ${plural(sales, "продажа", "продажи", "продаж")} с машины`, `mashinadan ${sales} ta sotuv`),
    payments > 0 && tt(`${payments} ${plural(payments, "оплата", "оплаты", "оплат")}`, `${payments} ta to'lov`),
    visits > 0 && tt(`${visits} ${plural(visits, "визит", "визита", "визитов")}`, `${visits} ta tashrif`),
    shops > 0 && tt(`${shops} ${plural(shops, "магазин", "магазина", "магазинов")}`, `${shops} ta do'kon`),
  ].filter((x): x is string => Boolean(x));
  return parts.length < 2 ? parts[0] ?? "" : parts.slice(0, -1).join(", ") + tt(" и ", " va ") + parts[parts.length - 1];
}
