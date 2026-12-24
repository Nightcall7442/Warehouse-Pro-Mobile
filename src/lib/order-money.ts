/**
 * Деньги заказа — в одном месте.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * Формула суммы строки была выписана в app/order/new.tsx ЧЕТЫРЕ раза:
 *
 *     l.unitPrice * Number(l.quantity || 0) * (1 - Number(l.discount || 0) / 100)
 *
 * — в корзине, в подсчёте итога, в списке проверки и, без скидки, в зачёркнутой
 * цене. Четыре копии одной формулы расходятся не «когда-нибудь», а на первой же
 * правке: поправят скидку в корзине, а итог посчитается по-старому, и агент
 * увидит одну сумму на экране товара и другую на экране подтверждения.
 *
 * ── Что чинится заодно ──────────────────────────────────────────────────────
 *
 * Скидка не ограничивалась ничем. Агент набирает «150» вместо «15» — множитель
 * становится −0.5, и строка уходит в МИНУС, уменьшая общий счёт. Заказ на
 * такую сумму уезжает на сервер: экран показывает то, что посчитал.
 *
 * Количество читалось через Number() напрямую. На цифровой клавиатуре легко
 * набрать одну точку, и Number(".") — это NaN. Одна точка в одной строке
 * превращала и её сумму, и ИТОГО в «NaN»: экран переставал показывать деньги
 * вовсе, а понять почему нельзя.
 *
 * Отрицательное количество Number() тоже принимает: минус на цифровой
 * клавиатуре есть.
 */

import { priceAt, type PriceTier } from "./price-tiers";

export interface MoneyLine {
  /** Цена из каталога при количестве 1 — не обязательно цена строки, см. linePrice. */
  unitPrice: number;
  /**
   * Ступени прайс-листа («от 10 — 8500»), как их отдал каталог магазина.
   * Нет — у товара нет ступеней, или сервер старый и их не присылает.
   */
  tiers?: readonly PriceTier[] | null;
  /** Поле ввода, поэтому строка: «2.5», «», «.», «-3». */
  quantity: string | number;
  /** Проценты, 0–100. */
  discount?: string | number;
}

/**
 * Число из поля ввода.
 *
 * Пустое поле, одна точка и мусор — это ноль, а не NaN: на экране агента NaN
 * не значит ничего, а ноль честно показывает, что строка ещё не заполнена.
 * Отрицательные не пропускаем — ни количества, ни скидки со знаком минус не
 * бывает.
 */
export function parseAmount(value: string | number | null | undefined): number {
  // Запятая — десятичный знак, пробелы (и неразрывные) — разряды: «1 500,50».
  const num = typeof value === "number" ? value : Number(String(value ?? "").replace(/[\s\u00a0]/g, "").replace(",", "."));
  if (!Number.isFinite(num) || num < 0) return 0;
  return num;
}

/** Чем разделяют тысячи: пробел, неразрывный, узкий, апостроф. */
const GAPS = /[\s\u00a0\u202f\u2009']/g;

/**
 * Сумма денег, как её набирают: «5 000 000», «5.000.000», «50.000», «5000,50».
 *
 * Точка или запятая перед тремя цифрами — разряды, а не дробь: сум с тремя
 * знаками после запятой не бывает. parseAmount читал «1.500.000» как ноль, и
 * заказ закрывался «без денег», а «150.000» — как сто пятьдесят. Количеству это
 * правило не годится: 2.500 кг бывают.
 *
 * null — поле пустое, NaN — в нём не число.
 */
export function parseSum(raw: string | null | undefined): number | null {
  const s = String(raw ?? "").replace(GAPS, "");
  if (s === "") return null;
  const n = Number(s.replace(/[.,](?=\d{3}(?:\D|$))/g, "").replace(",", "."));
  return n >= 0 ? n : NaN;
}

/** Сумма для сервера: он берёт не больше двух знаков после точки. */
export const sumText = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(2));

/**
 * Количество из поля ввода, зажатое остатком.
 *
 * Раньше поле возврата пересчитывалось на каждом нажатии выражением
 * `String(Math.max(0, Math.min(max, Number(v) || 0)))` и тут же переписывало
 * само себя. Набранная точка исчезала на лету: «1.» → 1 → «1», и дробное
 * количество ввести было нельзя вовсе, а запятая обнуляла поле. Полкило
 * весового товара уходило в недостачу склада, а не в возврат магазина.
 *
 * Разбор строки и ограничение остатком — разные дела: строку хранит поле,
 * число получается отсюда и только при отправке.
 */
export function clampQty(value: string | number | null | undefined, max: number): number {
  return Math.min(max, parseAmount(value));
}

/** До тийина: сервер принимает не больше двух знаков после точки. */
const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Сколько стоит то, что магазин оставил после частичного возврата.
 *
 * Считается как на сервере (courier-delivery): товар по ценам строк минус
 * скидка заказа В ПРОЦЕНТАХ. Экран вычитал возврат без скидки: заказ на 1000
 * со скидкой 10 %, вернули на 500 — экран говорил 400, сервер записывал 450,
 * и 50 молча уходили магазину в долг.
 */
export function keptAfterReturn(
  order: { subtotal: string | number; discount?: string | number | null; items: ReadonlyArray<{ id: number; quantity: string | number; unitPrice: string | number }> },
  returned: Readonly<Record<number, string | undefined>>,
): number {
  const kept = order.items.reduce((s, item) => {
    const qty = Number(item.quantity);
    return s + round2(qty - clampQty(returned[item.id], qty)) * Number(item.unitPrice);
  }, 0);
  const subtotal = Number(order.subtotal);
  const rate = subtotal > 0 ? Number(order.discount ?? 0) / subtotal : 0;
  return Math.max(0, round2(kept * (1 - rate)));
}

/** Сколько ещё взять по заказу: сумма минус то, что по нему уже заплачено. */
export function dueNow(total: number, alreadyPaid: string | number | null | undefined): number {
  return Math.max(0, round2(total - parseAmount(alreadyPaid)));
}

/** Скидка в процентах, зажатая в 0–100: строка заказа не может стоить меньше нуля. */
export function clampDiscount(value: string | number | null | undefined): number {
  return Math.min(100, parseAmount(value));
}

/**
 * Цена единицы в строке — при ЕЁ количестве.
 *
 * Сервер считает заказ по ступеням прайс-листа, а экран брал цену при одной
 * штуке: агент называл магазину 10 × 9 000, заказ создавался на 10 × 8 500, и
 * накладная расходилась с тем, что сказано вслух. Теперь цена выбирается тем
 * же правилом, что и на сервере, и меняется вместе с количеством.
 */
export function linePrice(line: MoneyLine): number {
  return Number(priceAt(String(line.unitPrice), line.tiers, parseAmount(line.quantity)));
}

/** Сумма строки со скидкой. */
export function lineTotal(line: MoneyLine): number {
  return lineTotalBeforeDiscount(line) * (1 - clampDiscount(line.discount) / 100);
}

/** Сумма строки до скидки — та самая зачёркнутая цена. */
export function lineTotalBeforeDiscount(line: MoneyLine): number {
  return linePrice(line) * parseAmount(line.quantity);
}

/** Итог заказа: сумма и количество единиц. */
export function orderTotals(lines: MoneyLine[]): { subtotal: number; totalQty: number } {
  let subtotal = 0;
  let totalQty = 0;
  for (const line of lines) {
    subtotal += lineTotal(line);
    totalQty += parseAmount(line.quantity);
  }
  return { subtotal, totalQty };
}

/**
 * Сумма заказа, который ещё лежит в очереди на телефоне.
 *
 * Было: в списке заказов отложенный заказ значился только счётчиком «1 не
 * отправлен» — ни магазина, ни суммы, ни времени. Названная владельцу
 * сумма (quotedTotal) в записи есть; у записей, сделанных до её появления,
 * считается по строкам — так же, как считалась на экране оформления.
 */
export function offlineOrderTotal(o: { quotedTotal?: number; input: { items: MoneyLine[] } }): number {
  return o.quotedTotal ?? orderTotals(o.input.items).subtotal;
}
