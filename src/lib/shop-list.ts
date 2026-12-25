/**
 * Список магазинов: кто попал, в каком порядке, под каким заголовком.
 *
 * Отдельно от экрана, чтобы порядок и маршрут проверялись числами.
 */
import type { Shop } from "../api";
import { tt } from "../i18n";
import { finder } from "./search-text";
import { kmBetween, routeLink, spotFrom, wayFrom, type Spot } from "./way";

export type { Spot };
export type ShopRowItem =
  | { type: "head"; key: string; title: string; count: number; route?: boolean }
  | { type: "shop"; key: string; shop: Shop; km: number | null; first: boolean; last: boolean };

/** «Рядом», «Все» или один район. Имя района с приставкой: район могли назвать «near». */
export type ShopView = "near" | "all" | `area:${string}`;

const collator = (a: string, b: string) => a.localeCompare(b, "ru");
export const areaOf = (s: Shop): string => s.district || s.city || tt("Другие", "Boshqalar");

export const spotOf = (s: Pick<Shop, "gpsLat" | "gpsLng">): Spot | null => spotFrom(s.gpsLat, s.gpsLng);

export function kmTo(s: Shop, me: Spot | null): number | null {
  const at = me && spotOf(s);
  return me && at ? kmBetween(me, at) : null;
}

/** «450 м», «1,2 км», «14 км»: десятые доли — пока они что-то значат. */
export function distanceText(km: number): string {
  if (km < 0.995) return tt(`${Math.max(10, Math.round(km * 100) * 10)} м`, `${Math.max(10, Math.round(km * 100) * 10)} m`);
  const n = km < 9.95 ? km.toFixed(1).replace(".", ",") : String(Math.round(km));
  return tt(`${n} км`, `${n} km`);
}

/** Имя, хозяин, район, адрес; телефон — по цифрам, как бы его ни записали. */
export function shopFinder(query: string): (s: Shop) => boolean {
  const hit = finder(query);
  const digits = query.replace(/\D/g, "");
  const phone = digits.length >= 4 && digits.length === query.replace(/[\s()+-]/g, "").length;
  return s => hit(s.name, s.ownerName, s.district, s.city, s.address) || (phone && (s.phone ?? "").replace(/\D/g, "").includes(digits));
}

interface Placed { shop: Shop; km: number | null }
const byName = (a: Placed, b: Placed) => collator(a.shop.name, b.shop.name);
const byWay = (a: Placed, b: Placed) => (a.km ?? Infinity) - (b.km ?? Infinity) || byName(a, b);

export function shopRows(shops: readonly Shop[], view: ShopView, query: string, me: Spot | null): ShopRowItem[] {
  const placed: Placed[] = shops.map(shop => ({ shop, km: kmTo(shop, me) }));
  const out: ShopRowItem[] = [];
  const block = (title: string, list: Placed[], head: boolean, route = false) => {
    if (list.length === 0) return;
    if (head) out.push({ type: "head", key: `h-${title}`, title, count: list.length, route });
    list.forEach(({ shop, km }, i) => out.push({ type: "shop", key: `s-${shop.id}`, shop, km, first: i === 0, last: i === list.length - 1 }));
  };

  // Ищут по всем магазинам, какой бы чип ни стоял: набрал имя — оно нашлось.
  if (query.trim()) {
    const found = shopFinder(query);
    block(tt("Найдено", "Topildi"), placed.filter(p => found(p.shop)).sort(byWay), true);
    return out;
  }
  if (view === "near" && me) {
    block(tt("Рядом с вами", "Sizga yaqin"), placed.filter(p => p.km !== null).sort(byWay), true, true);
    // Без точки расстояния нет. Раньше такие молча стояли в самом конце, будто дальние.
    block(tt("Без точки на карте", "Xaritada belgilanmagan"), placed.filter(p => p.km === null).sort(byName), true);
    return out;
  }
  if (view.startsWith("area:")) {
    block("", placed.filter(p => `area:${areaOf(p.shop)}` === view).sort(me ? byWay : byName), false);
    return out;
  }
  const areas = new Map<string, Placed[]>();
  for (const p of placed) areas.set(areaOf(p.shop), [...(areas.get(areaOf(p.shop)) ?? []), p]);
  for (const [name, list] of [...areas].sort(([a], [b]) => collator(a, b))) block(name, list.sort(byName), true);
  return out;
}

/** Районы с числом магазинов — для чипов. */
export function shopAreas(shops: readonly Shop[]): { name: string; count: number }[] {
  const areas = new Map<string, number>();
  for (const s of shops) areas.set(areaOf(s), (areas.get(areaOf(s)) ?? 0) + 1);
  return [...areas].map(([name, count]) => ({ name, count })).sort((a, b) => collator(a.name, b.name));
}

/** Больше точек карта в одной ссылке не держит, да и за день столько не объехать. */
export const ROUTE_LIMIT = 20;

/** Объезд ближайших: те, что в радиусе, по порядку объезда. */
export function routeAround(shops: readonly Shop[], me: Spot, radiusKm: number): Shop[] {
  const near = shops
    .flatMap(item => { const at = spotOf(item); const km = at ? kmBetween(me, at) : Infinity; return at && km <= radiusKm ? [{ item, at, km }] : []; })
    .sort((a, b) => a.km - b.km)
    .slice(0, ROUTE_LIMIT);
  return wayFrom(near, me);
}

/** Сколько ехать до каждой точки от предыдущей, по прямой; до первой — от меня. */
export function legsKm(way: readonly Shop[], me: Spot): number[] {
  let here = me;
  return way.map(s => {
    const at = spotOf(s) ?? here;
    const km = kmBetween(here, at);
    here = at;
    return km;
  });
}

export const routeUrl = (shops: readonly Shop[]): string => routeLink(shops.flatMap(s => spotOf(s) ?? []));
