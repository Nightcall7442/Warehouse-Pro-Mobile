/**
 * Долги моих заказов — собранные по магазинам.
 *
 * В точке говорят о магазине целиком («сколько я вам должен?»), а платят по
 * накладным: сумма сверху, под ней — заказы. Деньги, которые уже взяты, второй
 * раз не просят, где бы они ни были: у курьера, у самого агента или в очереди
 * телефона.
 */
import type { MyDebt } from "../api";
import { localDay } from "./dates";

export interface OrderDebt {
  orderId: number;
  orderNumber: string;
  createdAt: string;
  /** Сколько дней висит, по календарю. */
  days: number;
  total: number;
  /** Вернули товара на сумму. */
  returned: number;
  /** Взято наличными, касса ещё не приняла. */
  inHand: number;
  /** Осталось попросить. */
  remaining: number;
}

export interface ShopDebt {
  shopId: number;
  name: string;
  phone: string | null;
  address: string | null;
  orders: OrderDebt[];
  remaining: number;
  inHand: number;
  /** Самому старому из неоплаченных. */
  days: number;
}

/** Оплата, ещё не ушедшая с телефона. */
export interface TakenPayment { order: { id: number }; amount: number; method: "cash" | "card" | "transfer" }

const cents = (n: number) => Math.round(n * 100) / 100;
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Возраст по календарю, как в «Долгах магазинов» у офиса: вчерашний заказ — один день, даже если прошло два часа. */
export function debtDays(createdAt: string, today: string): number {
  const days = Math.round((utc(today) - utc(localDay(createdAt))) / 86_400_000);
  return days > 0 ? days : 0;
}

/** Порядок сервера сохраняется — от самых старых; магазины, где всё уже взято, — в конце: ехать туда не за чем. */
export function shopsInDebt(debts: readonly MyDebt[], taken: readonly TakenPayment[], today: string): ShopDebt[] {
  const shops = new Map<number, ShopDebt>();
  for (const d of debts) {
    const mine = taken.filter(p => p.order.id === d.orderId);
    const asked = Number(d.remaining) || 0;
    const sum = Math.min(asked, mine.reduce((acc, p) => acc + p.amount, 0));
    const cash = mine.reduce((acc, p) => acc + (p.method === "cash" ? p.amount : 0), 0);
    const order: OrderDebt = {
      orderId: d.orderId, orderNumber: d.orderNumber, createdAt: d.createdAt, days: debtDays(d.createdAt, today),
      total: Number(d.total) || 0, returned: Number(d.returned) || 0,
      inHand: cents((Number(d.inHand) || 0) + Math.min(sum, cash)), remaining: cents(asked - sum),
    };
    if (order.remaining <= 0 && order.inHand <= 0) continue;
    const shop = shops.get(d.shopId) ?? { shopId: d.shopId, name: d.shopName, phone: d.shopPhone, address: d.shopAddress, orders: [], remaining: 0, inHand: 0, days: 0 };
    shop.orders.push(order);
    shop.remaining = cents(shop.remaining + order.remaining);
    shop.inHand = cents(shop.inHand + order.inHand);
    if (order.remaining > 0) shop.days = Math.max(shop.days, order.days);
    shops.set(d.shopId, shop);
  }
  const all = [...shops.values()];
  return [...all.filter(s => s.remaining > 0), ...all.filter(s => s.remaining <= 0)];
}

export interface DebtTotals { remaining: number; inHand: number; /** Сколько магазинов объехать. */ shops: number; days: number }

export function debtTotals(shops: readonly ShopDebt[]): DebtTotals {
  return shops.reduce<DebtTotals>((acc, s) => ({
    remaining: cents(acc.remaining + s.remaining), inHand: cents(acc.inHand + s.inHand),
    shops: acc.shops + (s.remaining > 0 ? 1 : 0), days: Math.max(acc.days, s.days),
  }), { remaining: 0, inHand: 0, shops: 0, days: 0 });
}

export function findDebts(shops: readonly ShopDebt[], search: string): ShopDebt[] {
  const needle = search.trim().toLowerCase();
  if (!needle) return [...shops];
  return shops.filter(s => s.name.toLowerCase().includes(needle) || (s.address ?? "").toLowerCase().includes(needle) || s.orders.some(o => o.orderNumber.toLowerCase().includes(needle)));
}

/** Одна сумма на несколько заказов: сначала закрываются старые. Заказ, до которого не дошло, в ответе — ноль. */
export function spreadPayment(orders: readonly OrderDebt[], amount: number): Map<number, number> {
  let left = amount;
  return new Map(orders.map(o => {
    const part = cents(Math.max(0, Math.min(o.remaining, left)));
    left = cents(left - part);
    return [o.orderId, part];
  }));
}
