import type { TrendPoint } from "../api";
import { dayKey, daysAgo } from "./dates";

export type SalesRange = "7d" | "30d" | "month";
export interface SalesDay { at: Date; sum: number; orders?: number }

/**
 * Все дни периода по порядку. Сервер присылает только те, где заказы были;
 * пропущенный день — это ноль, а не «нет данных», и столбик под него нужен.
 *
 * Раньше график брал последние семь точек ответа при любом периоде: «30 дней»
 * и «Месяц» показывали ту же неделю.
 */
export function daysOfRange(points: readonly TrendPoint[], range: SalesRange, now = new Date()): SalesDay[] {
  const count = range === "7d" ? 7 : range === "30d" ? 30 : now.getDate();
  const by = new Map(points.map(p => [String(p.date).slice(0, 10), p]));
  return Array.from({ length: count }, (_, i) => {
    const at = daysAgo(count - 1 - i, now);
    const p = by.get(dayKey(at));
    return { at, sum: Number(p?.revenue) || 0, orders: Number(p?.orderCount) || 0 };
  });
}
