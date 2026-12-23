/** Заказы всей фирмы: какие есть отборы и что каждый спрашивает у сервера. */
import type { OrderCounts, OrderStatusName } from "../api";
import type { DayRow } from "./order-days";

export type CompanyView = "all" | "hold" | "new" | "work" | "way" | "money" | "done" | "off";

/** Порядок чипов — порядок дел: сначала то, что стоит без офиса. */
export const COMPANY_VIEWS: readonly CompanyView[] = ["all", "hold", "new", "work", "way", "money", "done", "off"];

const ASKS: Record<CompanyView, { status?: OrderStatusName; awaitingMoney?: boolean }> = {
  all: {},
  hold: { status: "pending" },
  new: { status: "new" },
  work: { status: "processing" },
  way: { status: "shipped" },
  money: { awaitingMoney: true },
  done: { status: "delivered" },
  off: { status: "cancelled" },
};

export const askFor = (view: CompanyView) => ASKS[view];

/** Сколько заказов в отборе; о закрытых число ничего не говорит — без него. */
export function countOf(view: CompanyView, c: OrderCounts | undefined): number | undefined {
  if (!c) return undefined;
  switch (view) {
    case "hold": return Number(c.pendingCount);
    case "new": return Number(c.newCount);
    case "work": return Number(c.processingCount);
    case "way": return Number(c.shippedCount);
    case "money": return Number(c.awaitingMoneyCount);
    default: return undefined;
  }
}

/**
 * Сумму дня называем, когда день загружен целиком. Список приходит частями, и
 * у последнего загруженного дня заказов может оказаться больше: «3 заказа ·
 * 900 000» над днём, где их двадцать, — неправда.
 */
export function wholeDays<T>(rows: readonly DayRow<T>[], more: boolean): Set<string> {
  const days = rows.flatMap(r => (r.type === "day" ? [r.key] : []));
  return new Set(more ? days.slice(0, -1) : days);
}
