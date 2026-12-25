/**
 * Магазин, заведённый посреди заказа, — самому заказу.
 *
 * Заказ на новую точку начинают с «Новый заказ» → «+». Магазин создавался, и
 * человек оказывался в прежнем списке: искать там то, что только что набрал.
 */
import type { Shop } from "../api";

let made: Shop | null = null;

export function handShop(shop: Shop): void { made = shop; }

/** Отдаётся один раз: следующему заказу он не нужен. */
export function takeShop(): Shop | null {
  const shop = made;
  made = null;
  return shop;
}
