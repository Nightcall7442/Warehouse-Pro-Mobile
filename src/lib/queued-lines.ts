import type { CartLine } from "./cart";

interface Kept {
  lines?: CartLine[];
  input: { items: { productId: number; quantity: number; unitPrice?: number | string; discount?: number }[] };
}

/** Состав заказа, который ещё на телефоне, — строками, какими его набирали. */
export function queuedLines(o: Kept): CartLine[] {
  if (o.lines?.length) return o.lines;
  // Записи прежних сборок — без названий: их подставит каталог.
  return o.input.items.map(i => ({
    productId: i.productId, name: "", unitPrice: Number(i.unitPrice) || 0, quantity: String(i.quantity), discount: String(i.discount ?? 0), available: null,
  }));
}
