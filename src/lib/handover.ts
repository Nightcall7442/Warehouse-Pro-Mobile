/**
 * Сдача заказа: что магазин взял, сколько отдал и что из этого уйдёт на сервер.
 *
 * Раньше выбирали из четырёх исходов — «оплачен», «частично оплачен»,
 * «возврат», «частичный возврат», — где товар перемешан с деньгами. «Половину
 * вернули, за остальное заплатили» приходилось считать в уме и набирать
 * руками, а «взяли всё, отдадут в пятницу» записать было нельзя вовсе. Теперь
 * вопроса два: что с товаром и что с деньгами.
 */
import type { CompleteDeliveryInput, PayWay } from "../api";
import { tt } from "../i18n";
import { clampQty, dueNow, keptAfterReturn, parseAmount, parseSum, sumText } from "./order-money";
import { dayDate, shiftDay } from "./team-plans";
import { dayChoices, type DayChoice } from "./promised-delivery";
import type { Lang } from "../i18n";

export interface HandoverItem {
  id: number; productName: string | null; unit?: string | null; quantity: string; unitPrice: string;
  photoUrl?: string | null;
}

/** Заказ глазами курьера у двери. */
export interface Handover {
  id: number;
  orderNumber: string;
  shopName: string | null;
  total: string;
  subtotal: string;
  discount?: string | null;
  paidTotal?: string;
  /** Отсрочка магазина в днях: дольше срок доплаты назначает офис. */
  graceDays?: number;
  /** Как договорились платить, когда оформляли заказ. */
  paymentMethod?: string | null;
  /** Уже закрыт: сдавать нечего. */
  closed?: boolean;
  items: HandoverItem[];
}

/** Что взяли: всё, часть, ничего. */
export type Taken = "all" | "part" | "none";
/** Что отдали: всю сумму, сколько-то, ничего. */
export type Given = "full" | "other" | "none";

export interface HandoverForm {
  taken: Taken;
  /** null — ещё не сказано. За человека не решаем: забытая сумма ложилась магазину в долг. */
  given: Given | null;
  sum: string;
  way: PayWay;
  /** До какого дня обещали остаток: «ГГГГ-ММ-ДД». */
  due: string | null;
  reason: string | null;
  /** Сколько вернули — как набрано, по строкам заказа. */
  returned: Readonly<Record<number, string>>;
  notes: string;
}

/**
 * Сервер пропускает столько сверх остатка: «сдачу оставьте себе»
 * (web api/services/payment, CASH_ROUNDING_TOLERANCE_TIYIN).
 */
const ROUNDING = 500;

export interface HandoverSummary {
  /** Заплачено раньше. */
  prepaid: number;
  /** Взять сейчас: за то, что оставили, минус заплаченное. */
  owed: number;
  /** Сколько отдали. */
  cash: number;
  /** Останется магазину в долг. */
  debt: number;
  /** Не взяли ничего — сразу или строка за строкой. */
  refused: boolean;
  returnedItems: { itemId: number; returnedQty: number }[];
  /** Что не так с набранной суммой. */
  sumProblem: string | null;
  /** Чего ещё не хватает, чтобы закрыть доставку; null — можно. */
  problem: string | null;
}

/** Что не так с набранной суммой: проверяется до отправки, без связи отказ сервера придёт, когда курьер уже уехал. */
function sumTrouble(sum: number | null, raw: string, owed: number): string | null {
  if (sum === null || sum === 0) return null;
  if (Number.isNaN(sum)) return tt(`«${raw.trim()}» не читается. Напишите цифрами, например 150 000`, `«${raw.trim()}» tushunarsiz. Raqamlar bilan yozing, masalan 150 000`);
  if (sum <= owed + ROUNDING) return null;
  const left = owed.toLocaleString("ru");
  return tt(`Больше, чем осталось взять: ${left}`, `Olinishi kerak bo'lganidan ko'p: ${left}`);
}

export function summaryOf(order: Handover, form: HandoverForm): HandoverSummary {
  const back = form.taken === "part" ? order.items.map(item => ({ item, returnedQty: clampQty(form.returned[item.id], Number(item.quantity)) })) : [];
  const returnedItems = back.filter(b => b.returnedQty > 0).map(b => ({ itemId: b.item.id, returnedQty: b.returnedQty }));
  const refused = form.taken === "none" || (back.length > 0 && back.every(b => b.returnedQty >= Number(b.item.quantity)));

  const total = Number(order.total) || 0;
  const prepaid = parseAmount(order.paidTotal);
  const owed = refused ? 0 : dueNow(form.taken === "part" ? keptAfterReturn(order, form.returned) : total, prepaid);
  const sum = form.given === "other" ? parseSum(form.sum) : form.given === "full" ? owed : 0;
  const sumProblem = form.given === "other" && owed > 0 ? sumTrouble(sum, form.sum, owed) : null;
  const cash = owed > 0 && sum !== null && !Number.isNaN(sum) ? sum : 0;

  const problem =
    form.taken === "part" && returnedItems.length === 0 ? tt("Отметьте, что вернули", "Nima qaytarilganini belgilang")
    : owed <= 0 ? null
    : form.given === null ? tt("Отметьте, сколько отдали", "Qancha berishganini belgilang")
    : form.given === "other" && (sum === null || sum === 0) ? tt("Напишите, сколько отдали", "Qancha berishganini yozing")
    : sumProblem;
  return { prepaid, owed, cash, debt: Math.max(0, Math.round((owed - cash) * 100) / 100), refused, returnedItems, sumProblem, problem };
}

/** То, что уходит на сервер. Звать, когда problem пуст. */
export function handoverInput(order: Handover, form: HandoverForm): CompleteDeliveryInput {
  const s = summaryOf(order, form);
  const common = { orderId: order.id, returnReason: form.taken === "all" ? undefined : form.reason ?? undefined, notes: form.notes.trim() || undefined };
  // Возврат целиком сервер с оплатой и сроком долга не принимает: долга по нему нет.
  if (s.refused) return { ...common, result: "returned" };
  const money = { paidAmount: sumText(s.cash), paymentMethod: form.way, debtDueDate: s.debt > 0 ? form.due ?? undefined : undefined };
  if (form.taken === "part") return { ...common, ...money, result: "partial_returned", returnedItems: s.returnedItems };
  return { ...common, ...money, result: s.debt > 0 ? "partial_paid" : "paid" };
}

/** «В долг» решили, ещё когда оформляли заказ, — денег у двери могут и не дать. */
export const agreedOnDebt = (order: Pick<Handover, "paymentMethod">): boolean => order.paymentMethod === "debt";

/** Способ, о котором договорились; о долге и о неизвестном — наличные. */
export const agreedWay = (order: Pick<Handover, "paymentMethod">): PayWay =>
  order.paymentMethod === "card" || order.paymentMethod === "transfer" ? order.paymentMethod : "cash";

const DAILY = 14;

/**
 * До какого дня можно обещать доплату: две недели — каждый день, дальше по
 * неделям и последний разрешённый. Дату набирали руками, и отказ «отсрочка
 * магазина четырнадцать дней» приходил, когда товар уже отдан.
 */
export function dueChoices(graceDays: number | undefined, today: string, lang: Lang): DayChoice[] {
  const last = Math.max(0, Math.floor(graceDays ?? DAILY));
  const near = dayChoices(dayDate(today), Math.min(last, DAILY) + 1, lang);
  const far: string[] = [];
  for (let n = DAILY + 7; n < last; n += 7) far.push(shiftDay(today, n));
  if (last > DAILY) far.push(shiftDay(today, last));
  return [...near, ...far.map(date => ({ date, label: `${date.slice(8)}.${date.slice(5, 7)}` }))];
}
