/** Порядок объезда и ссылка на него в картах. */
import { getDistanceKm } from "../hooks/useLocation";

export interface Spot { latitude: number; longitude: number }

/** Точка из ответа сервера: там координаты строками, а пустые — null. Ноль-ноль — это океан у Африки, а не магазин. */
export function spotFrom(lat: string | number | null | undefined, lng: string | number | null | undefined): Spot | null {
  if (lat === null || lat === undefined || lat === "" || lng === null || lng === undefined || lng === "") return null;
  const latitude = Number(lat), longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || (latitude === 0 && longitude === 0)) return null;
  return { latitude, longitude };
}

export const kmBetween = (a: Spot, b: Spot): number => getDistanceKm(a.latitude, a.longitude, b.latitude, b.longitude);

/**
 * От себя к ближайшей точке, от неё — к ближайшей из оставшихся.
 *
 * Просто «по расстоянию от меня» водило бы туда-обратно через весь город:
 * соседние магазины лежат по разные стороны от человека.
 */
export function wayFrom<T>(points: readonly { item: T; at: Spot }[], me: Spot): T[] {
  const left = [...points];
  const way: T[] = [];
  let here = me;
  while (left.length > 0) {
    let best = 0, bestKm = Infinity;
    left.forEach((p, i) => {
      const km = kmBetween(here, p.at);
      if (km < bestKm) { best = i; bestKm = km; }
    });
    const [next] = left.splice(best, 1);
    way.push(next.item);
    here = next.at;
  }
  return way;
}

/** Ссылка на маршрут: «широта,долгота» через «~», пустое начало — «я здесь». */
export const routeLink = (points: readonly Spot[]): string =>
  `https://yandex.ru/maps/?rtext=~${points.map(p => `${p.latitude},${p.longitude}`).join("~")}&rtt=auto`;
