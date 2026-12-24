/** Правка заказа без экрана: строки, что в них изменилось и на сколько станет заказ. */
import type { OrderDetail, Product } from "../api";
import { lineTotal } from "./order-money";

/** Столько знаков примечания принимает сервер. */
export const ORDER_NOTES_MAX = 500;

export interface EditLine {
  /** Строка заказа; нет — товар добавили здесь, на сервере строки ещё не существует. */
  itemId?: number;
  /** У своей строки цена из заказа и без ступеней: сервер её от количества не пересчитывает. */
  product: Product;
  /** Сколько было в заказе. */
  was: number;
  /** Сколько станет; 0 — строку убрали. */
  amount: number;
}

/** Изменить количество — { itemId, quantity }, убрать — то же с нулём, добавить товар — { productId, quantity }. */
export type ItemChange = { itemId?: number; productId?: number; quantity: number };

export function linesOf(order: Pick<OrderDetail, "items">): EditLine[] {
  return (order.items ?? []).map(i => ({
    itemId: i.id,
    product: { id: i.productId, name: i.productName, code: i.productCode, unit: i.unit, unitPrice: i.unitPrice, photoUrl: i.photoUrl, available: null },
    was: Number(i.quantity) || 0,
    amount: Number(i.quantity) || 0,
  }));
}

/**
 * Сколько товара станет в заказе.
 *
 * Своя строка остаётся на месте и с нулём: видно, что её убрали, и можно
 * вернуть. Тот же товар второй строкой не заводится — сервер такую пару
 * отвергает, — а ложится к своей. Новый встаёт первым: в длинном заказе
 * добавленное внизу пришлось бы искать.
 */
export function setAmount(lines: readonly EditLine[], product: Product, next: (was: number) => number): EditLine[] {
  const at = lines.findIndex(l => l.product.id === product.id);
  // До сотых — столько хранит база: 1,256 кг стало бы там 1,26, а сумма осталась бы прежней.
  const amount = Math.max(0, Math.round(next(at < 0 ? 0 : lines[at].amount) * 100) / 100);
  if (at < 0) return amount > 0 ? [{ product, was: 0, amount }, ...lines] : [...lines];
  if (amount === 0 && lines[at].itemId === undefined) return lines.filter((_, k) => k !== at);
  return lines.map((l, k) => (k === at ? { ...l, amount } : l));
}

/** Только изменённое: неназванные строки сервер оставляет как есть, поэтому убранная уходит нулём, а не пропадает. */
export function changesOf(lines: readonly EditLine[]): ItemChange[] {
  return lines.filter(l => l.amount !== l.was).map(l => (l.itemId === undefined ? { productId: l.product.id, quantity: l.amount } : { itemId: l.itemId, quantity: l.amount }));
}

/** На сколько строка: у добавленной — со ступенью при набранном количестве, как посчитает сервер. */
export const editLineTotal = (l: EditLine): number => lineTotal({ unitPrice: Number(l.product.unitPrice), tiers: l.product.tiers, quantity: l.amount });

/** Скидка заказа долей: сервер хранит её деньгами и при смене состава держит процент. */
export const discountRate = (order: Pick<OrderDetail, "subtotal" | "discount">): number => {
  const whole = Number(order.subtotal);
  return whole > 0 ? Number(order.discount ?? 0) / whole : 0;
};

/** Та же скидка в поле: «2.35», а без неё пусто. */
export const discountText = (order: Pick<OrderDetail, "subtotal" | "discount">): string => {
  const percent = discountRate(order) * 100;
  return percent > 0 ? String(Number(percent.toFixed(2))) : "";
};
