/**
 * Рейс курьера: что взять, что в пути и что уже отмечено.
 *
 * Список с сервера не знает об отметках, которые ещё на телефоне. Каждый экран
 * накладывал их сам: на «Доставках» заказ уже «ждал отправки», а на главной его
 * всё ещё предлагали везти.
 */
import type { Delivery } from "../api";
import { deliveryActionOrderId, type OfflineDeliveryAction } from "../store/offline";
import { dueNow } from "./order-money";
import { isHere, isOwnedBy } from "./queue-owner";

export interface Stop { order: Delivery; mark: OfflineDeliveryAction }

export interface Route {
  /** Отмечено на телефоне: ждёт отправки, или сервер отказал. */
  marked: Stop[];
  onWay: Delivery[];
  toTake: Delivery[];
}

/** «Выехал» — середина работы с заказом, всё остальное — её конец. */
const isFinal = (mark: OfflineDeliveryAction): boolean => mark.action.type !== "markOutForDelivery";

const out = (order: Delivery): Delivery => ({ ...order, deliveryStatus: "out_for_delivery" });

/** Отметки этого человека по номеру заказа. Заказ могли передать другому курьеру — чужая на его карточку не ложится. */
function byOrder(marks: OfflineDeliveryAction[], keep: (mark: OfflineDeliveryAction) => boolean): Map<number, OfflineDeliveryAction> {
  return new Map(marks.filter(keep).map(mark => [deliveryActionOrderId(mark.action), mark]));
}

/**
 * Список с учётом отметок, которые сервер уже принял, а перечитать его ещё не
 * успели: без этого доставленный заказ на мгновение вставал обратно «в пути».
 *
 * listAt — когда список загружен. Заказ, вернувшийся к тому же курьеру позже,
 * приходит уже новым списком, и старая отметка его не прячет.
 */
export function withAccepted(list: Delivery[], listAt: number, marks: OfflineDeliveryAction[], userId: number | undefined): Delivery[] {
  const accepted = byOrder(marks, m => m.synced && (m.sentAt ?? 0) > listAt && isOwnedBy(m, userId));
  if (!list.some(o => accepted.has(o.id))) return list;
  return list.flatMap(order => {
    const mark = accepted.get(order.id);
    if (!mark) return [order];
    return isFinal(mark) ? [] : [out(order)];
  });
}

export function routeOf(list: Delivery[], marks: OfflineDeliveryAction[], userId: number | undefined): Route {
  const waiting = byOrder(marks, m => isHere(m, userId));
  const route: Route = { marked: [], onWay: [], toTake: [] };
  for (const order of list) {
    const mark = waiting.get(order.id);
    // Отказ по «выехал» — тоже к отмеченным: там его причина и кнопки.
    if (mark && (isFinal(mark) || isRefused({ order, mark }))) route.marked.push({ order, mark });
    else if (mark) route.onWay.push(out(order));
    else if (order.deliveryStatus === "out_for_delivery") route.onWay.push(order);
    else if (order.deliveryStatus === "assigned") route.toTake.push(order);
  }
  return route;
}

const isRefused = (stop: Stop): boolean => stop.mark.retryable === false;

/** Отданное магазину: недовоз и полный возврат — не доставка. */
function isHandedOver({ action }: OfflineDeliveryAction): boolean {
  return action.type === "markDelivered" || (action.type === "completeDelivery" && action.input.result !== "returned");
}

export interface CourierDay {
  /** Что ещё везти: сперва то, по чему сервер отказал. */
  left: { order: Delivery; refused: boolean }[];
  delivered: number;
  total: number;
}

/**
 * Сколько довезено за день вместе с тем, что ещё на телефоне.
 *
 * Сервер не знает об отметках без связи: заказ пропадал из «осталось», а в
 * «доставлено» не прибавлялся, и день на глазах становился короче.
 *
 * @param known Довезено сегодня по счёту сервера.
 * @param isToday Отметка, пролежавшая без связи со вчера, — вчерашняя.
 */
export function courierDay(route: Route, known: number, isToday: (at: string) => boolean): CourierDay {
  const left = [
    ...route.marked.filter(isRefused).map(({ order }) => ({ order, refused: true })),
    ...[...route.onWay, ...route.toTake].map(order => ({ order, refused: false })),
  ];
  const delivered = known + route.marked.filter(s => !isRefused(s) && isHandedOver(s.mark) && isToday(s.mark.createdAt)).length;
  return { left, delivered, total: left.length + delivered };
}

/** Уже заплачено по заказу. Сервер прежней версии об этом молчит. */
export const paidOf = (order: Pick<Delivery, "paidTotal">): number => Number(order.paidTotal ?? 0) || 0;

/** Сколько взять у двери. */
export const dueOf = (order: Pick<Delivery, "total" | "paidTotal">): number => dueNow(Number(order.total) || 0, order.paidTotal);
