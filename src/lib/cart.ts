/*
  Корзина заказа: чистые помощники, без экрана — чтобы стенд проверял
  арифметику, а не камеру.
*/
import { barcodeKey } from "./barcode";
import { lineTotal } from "./order-money";
import type { PriceTier } from "./price-tiers";

export interface CartLine {
  productId: number;
  name: string;
  /** Цена при одной штуке; цена строки — linePrice (order-money.ts), со ступенями. */
  unitPrice: number;
  quantity: string;
  discount: string;
  /**
   * Остаток на складе. null — ещё не известен, и это не ноль: строка со сканера
   * приходила с нулём, рядом стояло «превышено!», и агент уходил от полки с
   * товаром в руках. Неизвестный остаток набору не мешает.
   */
  available: number | null;
  unit?: string;
  tiers?: readonly PriceTier[] | null;
}

/** Товар каталога — то, из чего складывается строка. */
interface Goods { id: number; name: string; unitPrice: string; available?: string | null; unit?: string; tiers?: readonly PriceTier[] | null }

/** Остаток из каталога: число или «неизвестно». */
export function parseStock(raw: string | number | null | undefined): number | null {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Ровно столько, сколько набрали; ноль убирает строку. Место строки в заказе не меняется. */
export function putLine(lines: CartLine[], p: Goods, amount: number, discount?: string): CartLine[] {
  // До грамма: 2,3 − 1 в числах телефона — 1,2999999999999998.
  const quantity = String(Math.round(amount * 1000) / 1000);
  const at = lines.findIndex(l => l.productId === p.id);
  if (!(Number(quantity) > 0)) return at < 0 ? lines : lines.filter((_, k) => k !== at);
  if (at < 0) return [...lines, { productId: p.id, name: p.name, unitPrice: Number(p.unitPrice), quantity, discount: discount ?? "0", available: parseStock(p.available), unit: p.unit, tiers: p.tiers }];
  return lines.map((l, k) => (k === at ? { ...l, quantity, discount: discount ?? l.discount } : l));
}

export function bumpLine(lines: CartLine[], p: Goods, delta: number): CartLine[] {
  return putLine(lines, p, Number(lines.find(l => l.productId === p.id)?.quantity ?? 0) + delta);
}

/** «−» и «+» у количества: к ближайшему целому, но «−» никогда не прибавляет — 0,5 остаётся 0,5. */
export function stepDown(quantity: string): string {
  const q = Number(quantity) || 0;
  return q <= 1 ? quantity : String(Math.max(1, Math.ceil(q) - 1));
}
export const stepUp = (quantity: string): string => String(Math.floor(Number(quantity) || 0) + 1);

/**
 * «Взять сколько есть»: где набрано больше остатка — ставим остаток, чего нет
 * вовсе — убираем. Скидка и место строки остаются; неизвестный остаток — не нехватка.
 */
export function fitStock(lines: CartLine[], stock: ReadonlyMap<number, number | null>): CartLine[] {
  return lines.flatMap(l => {
    const left = stock.get(l.productId) ?? null;
    if (left === null || Number(l.quantity) <= left) return [l];
    return left > 0 ? [{ ...l, quantity: String(left) }] : [];
  });
}

/**
 * Скан → товар из каталога. Штрих-код поставщика раньше складского кода: цифры
 * своего кода могут совпасть с чужим штрих-кодом.
 */
export function findScanned<T extends { code?: string; barcode?: string | null }>(products: readonly T[], code: string): T | undefined {
  const plain = code.trim().toLowerCase();
  if (!plain) return undefined;
  const key = barcodeKey(plain);
  return products.find(p => !!p.barcode && barcodeKey(p.barcode) === key) ?? products.find(p => p.code?.trim().toLowerCase() === plain);
}

/** Сколько позиций и на сколько — для строки внизу окна; цена по ступеням, как у сервера. */
export function cartSummary(lines: CartLine[]): { count: number; total: number } {
  return {
    count: lines.length,
    total: lines.reduce((s, l) => s + lineTotal(l), 0),
  };
}

