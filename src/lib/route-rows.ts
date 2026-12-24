/**
 * Рейс строками списка: что под каким заголовком и какая точка развёрнута.
 *
 * Раньше у каждой точки стояли поле суммы и пять кнопок: на экран помещалась
 * одна, и до двенадцатой листали двенадцать экранов.
 */
import type { Delivery } from "../api";
import type { Route, Stop } from "./route";
import { spotFrom, wayFrom, type Spot } from "./way";

export type RoutePart = "marked" | "way" | "take";
export type RouteItem =
  | { type: "head"; key: string; part: RoutePart; count: number }
  | { type: "marked"; key: string; stop: Stop; first: boolean; last: boolean }
  /** n — место в рейсе: сперва те, что в пути. */
  | { type: "stop"; key: string; part: "way" | "take"; order: Delivery; n: number; next: boolean; open: boolean; first: boolean; last: boolean };

export const spotOf = (order: Delivery): Spot | null => spotFrom(order.shopGpsLat, order.shopGpsLng);

/** Номера заказов «сначала ближайшие». Магазины без точки на карте не попадают: их место неизвестно. */
export const nearestFirst = (orders: readonly Delivery[], me: Spot): number[] =>
  wayFrom(orders.flatMap(o => { const at = spotOf(o); return at ? [{ item: o.id, at }] : []; }), me);

function inOrder(orders: readonly Delivery[], near: readonly number[] | null): readonly Delivery[] {
  if (!near) return orders;
  const place = new Map(near.map((id, i) => [id, i]));
  return [...orders].sort((a, b) => (place.get(a.id) ?? near.length) - (place.get(b.id) ?? near.length));
}

/** Развёрнута одна точка — та, что выбрали, иначе следующая. Отмеченные — первыми: видно, что отметка не потерялась. */
export function routeRows(route: Route, picked: number | null, near: readonly number[] | null = null): RouteItem[] {
  const way = inOrder(route.onWay, near), take = inOrder(route.toTake, near);
  const all = [...way, ...take];
  const open = all.some(o => o.id === picked) ? picked : all[0]?.id ?? null;
  const head = (part: RoutePart, count: number): RouteItem[] => (count > 0 ? [{ type: "head", key: `h-${part}`, part, count }] : []);
  const stops = (part: "way" | "take", list: readonly Delivery[], before: number) => list.map((order, i): RouteItem => ({
    type: "stop", key: `s-${order.id}`, part, order, n: before + i + 1,
    next: before + i === 0, open: order.id === open, first: i === 0, last: i === list.length - 1,
  }));
  return [
    ...head("marked", route.marked.length),
    ...route.marked.map((stop, i): RouteItem => ({ type: "marked", key: `m-${stop.order.id}`, stop, first: i === 0, last: i === route.marked.length - 1 })),
    ...head("way", way.length), ...stops("way", way, 0),
    ...head("take", take.length), ...stops("take", take, way.length),
  ];
}
