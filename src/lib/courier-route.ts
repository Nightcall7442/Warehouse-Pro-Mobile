/*
  Что курьер делает с точкой маршрута — без экрана, чтобы стенд проверял
  адреса и причины, а не карточки.
*/

import { deliveryFailInputError, type DeliveryFailReason } from "./delivery-fail-reason";
import { businessToday } from "./business-day";

/**
 * Куда ведёт кнопка «На карте».
 *
 * Было: карта открывалась по ТЕКСТУ адреса. В махалле «ул. Навои, 12» —
 * это пять разных домов на карте, а магазин без таблички не находится
 * вовсе; курьер звонил оператору. Координаты точки при этом лежали в том
 * же ответе сервера (shopGpsLat/shopGpsLng) и не использовались.
 *
 * Теперь: есть координаты — маршрут до точки от текущего места
 * (rtext=~lat,lng, пустое начало — «я здесь»); нет — прежний поиск по
 * адресу; нет ни того ни другого — null, и кнопки не будет.
 */
export function mapUrl(point: { shopGpsLat?: string | null; shopGpsLng?: string | null; shopAddress?: string | null; shopCity?: string | null }): string | null {
  const lat = Number(point.shopGpsLat);
  const lng = Number(point.shopGpsLng);
  // Number("") даёт 0 — а нулевые координаты это Гвинейский залив, не магазин.
  if (point.shopGpsLat && point.shopGpsLng && Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
    return `https://yandex.ru/maps/?rtext=~${lat},${lng}&rtt=auto`;
  }
  if (point.shopAddress) {
    const text = point.shopCity ? `${point.shopAddress}, ${point.shopCity}` : point.shopAddress;
    return `https://yandex.ru/maps/?text=${encodeURIComponent(text)}`;
  }
  return null;
}

/**
 * Что уходит на сервер по «не доставлено» или «перенести».
 *
 * Было: три русские фразы кнопками и свободный текст — сервер хранил их
 * строкой, отчёт складывал «Магазин закрыт» и «магазин закрыт.» в разные
 * строки. Теперь причина — код из общего с вебом списка
 * (lib/delivery-fail-reason, копия контракта), пояснение — отдельно, а день
 * переноса превращает отметку в перенос: заказ остаётся за курьером.
 *
 * null — ставить нечего: причина не выбрана, «Другое» без текста или текст
 * длиннее столбца на сервере. Кнопка в окне по этому null и гаснет.
 */
export interface FailChoice {
  reasonCode: DeliveryFailReason;
  note?: string;
  /** День переноса (ГГГГ-ММ-ДД, Ташкент); нет — это «не доставлено». */
  date?: string;
}

export function failChoice(code: DeliveryFailReason | null, note: string, date?: string | null): FailChoice | null {
  if (!code) return null;
  if (deliveryFailInputError(code, note)) return null;
  const text = note.trim();
  return { reasonCode: code, ...(text ? { note: text } : null), ...(date ? { date } : null) };
}

/**
 * Заказ перенесён на день позже сегодняшнего (Ташкент): сегодня его не везут.
 *
 * Список курьера приходит вместе с перенесёнными (includeLater) — ради
 * свёрнутого раздела «Перенесено». В маршрут дня, в счётчики и в «Выехал по
 * всем» они не идут.
 */
export function isLaterDelivery(d: { plannedDeliveryDate?: string | null }, now: Date = new Date()): boolean {
  return !!d.plannedDeliveryDate && d.plannedDeliveryDate.slice(0, 10) > businessToday(now);
}

/**
 * Порядок маршрута: сперва точки по месту, заданному диспетчером (routeSeq),
 * потом без места — в том порядке, в каком их отдал сервер. Сервер старой
 * версии места не знает и сортирует по-своему — тогда порядок его.
 */
export function byRoute<T extends { routeSeq?: number | null }>(list: readonly T[]): T[] {
  return list
    .map((d, i) => ({ d, i }))
    .sort((a, b) => (a.d.routeSeq ?? Infinity) - (b.d.routeSeq ?? Infinity) || a.i - b.i)
    .map(x => x.d);
}
