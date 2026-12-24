/** Продажа с машины: товар кузова в общем списке и деньги, которые отдал магазин. */
import type { PayWay, Product, VanDayLine, VanSaleInput } from "../api";
import { tt } from "../i18n";
import type { Given } from "./handover";
import { parseSum } from "./order-money";

/**
 * Товар кузова — как товар каталога: список, поиск, камера и набор у них общие.
 * Цена — этого магазина, если сервер её уже назвал.
 */
export const vanGoods = (lines: readonly VanDayLine[], prices: ReadonlyMap<number, number>): Product[] => lines.map(l => ({
  id: l.productId, name: l.name, unit: l.unit ?? undefined, category: l.category ?? undefined,
  code: l.code ?? undefined, barcode: l.barcode, photoUrl: l.photoUrl,
  unitPrice: String(prices.get(l.productId) ?? l.unitPrice), available: String(l.sellable),
}));

export interface VanMoney { given: Given; sum: string; way: PayWay }

export interface VanMoneySummary {
  /** Взяли сейчас. */
  paid: number;
  /** Останется магазину в долг. */
  credit: number;
  method: VanSaleInput["paymentMethod"];
  /** Что не так с набранной суммой — под полем; чего не хватает — рядом с кнопкой. */
  sumProblem: string | null;
  problem: string | null;
}

/** total — сумма сервера; null — ещё считает. */
export function vanMoney(total: number | null, { given, sum, way }: VanMoney): VanMoneySummary {
  const due = total ?? 0;
  if (given === "none") return { paid: 0, credit: due, method: "debt", sumProblem: null, problem: null };
  if (given === "full") return { paid: due, credit: 0, method: way, sumProblem: null, problem: null };
  const typed = parseSum(sum);
  const missing = typed === null || typed === 0;
  // Пока сумма продажи неизвестна, «больше» или «меньше» сказать не с чем.
  const sumProblem = missing ? null
    : Number.isNaN(typed) ? tt("Сумма не читается. Напишите цифрами, например 150 000", "Summa tushunarsiz. Raqamlar bilan yozing, masalan 150 000")
    : total !== null && typed > total ? tt("Оплата больше суммы продажи", "To'lov sotuv summasidan ko'p")
    : null;
  const paid = missing || Number.isNaN(typed) ? 0 : typed;
  return {
    paid, credit: Math.max(0, Math.round((due - paid) * 100) / 100), method: way, sumProblem,
    problem: missing ? tt("Напишите, сколько отдали", "Qancha berishganini yozing") : sumProblem,
  };
}
