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
  available: number | null;
  unit?: string;
  tiers?: readonly PriceTier[] | null;
}

/** Остаток из каталога: число или «неизвестно». */
export function parseStock(raw: string | number | null | undefined): number | null {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function bumpLine(lines: CartLine[], p: { id: number; name: string; unitPrice: string; available?: string | null; unit?: string; tiers?: readonly PriceTier[] | null }, delta: number): CartLine[] {
  const i = lines.findIndex(l => l.productId === p.id);
  if (i < 0) {
    if (delta <= 0) return lines;
    return [...lines, { productId: p.id, name: p.name, unitPrice: Number(p.unitPrice), quantity: String(delta), discount: "0", available: parseStock(p.available), unit: p.unit, tiers: p.tiers }];
  }
  const next = Number(lines[i].quantity || 0) + delta;
  if (next <= 0) return lines.filter((_, k) => k !== i);
  return lines.map((l, k) => (k === i ? { ...l, quantity: String(next) } : l));
}

/** «−» и «+» у количества: к ближайшему целому, но «−» никогда не прибавляет — 0,5 остаётся 0,5. */
export function stepDown(quantity: string): string {
  const q = Number(quantity) || 0;
  return q <= 1 ? quantity : String(Math.max(1, Math.ceil(q) - 1));
}
export const stepUp = (quantity: string): string => String(Math.floor(Number(quantity) || 0) + 1);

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

