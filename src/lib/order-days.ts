/**
 * Список заказов по дням: что показать, в каком порядке, что написать над днём.
 *
 * День считается по часам телефона: заказ, оформленный в 00:30, — сегодняшний,
 * хотя по Гринвичу он ещё вчера.
 */
import { localDay, moment } from "./dates";

export type OrderFilter = "all" | "new" | "hold" | "work" | "done" | "off";

/** «В работе» — принят и едет: агенту эти два состояния говорят одно: ждать. */
const KEEPS: Record<Exclude<OrderFilter, "all">, readonly string[]> = {
  new: ["new"],
  hold: ["pending"],
  work: ["processing", "shipped"],
  done: ["delivered"],
  off: ["cancelled", "returned"],
};

export const inFilter = (filter: OrderFilter, status: string): boolean => filter === "all" || KEEPS[filter].includes(status);

/** Отменённый и возвращённый — не деньги дня: их в сумме нет. */
const isMoney = (status: string): boolean => !KEEPS.off.includes(status);

interface Listed { id: number; status: string; total: string | number; createdAt: string }

export type DayRow<T> =
  | { type: "day"; key: string; at: Date | null; count: number; sum: number }
  | { type: "order"; key: string; order: T; first: boolean; last: boolean };

/** Плоский список для FlatList: день, его заказы, следующий день. Свежие — сверху. */
export function rowsByDay<T extends Listed>(orders: readonly T[], filter: OrderFilter): DayRow<T>[] {
  const shown = orders
    .filter(o => inFilter(filter, o.status))
    .map(order => ({ order, at: moment(order.createdAt) }))
    .sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0));
  const rows: DayRow<T>[] = [];
  let head: Extract<DayRow<T>, { type: "day" }> | null = null;
  shown.forEach(({ order, at }, i) => {
    const key = localDay(order.createdAt) || "no-date";
    const opens = head?.key !== `d-${key}`;
    if (opens) {
      head = { type: "day", key: `d-${key}`, at, count: 0, sum: 0 };
      rows.push(head);
    }
    head!.count += 1;
    if (isMoney(order.status)) head!.sum += Number(order.total) || 0;
    const next = shown[i + 1];
    rows.push({ type: "order", key: `o-${order.id}`, order, first: opens, last: !next || (localDay(next.order.createdAt) || "no-date") !== key });
  });
  return rows;
}
