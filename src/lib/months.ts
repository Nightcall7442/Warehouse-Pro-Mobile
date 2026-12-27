/** Месяцы назад и вперёд: границы для запроса и слова для шапки. */
import { dayKey, dayMonth, monthName, moment } from "./dates";

/** Первое число месяца, back месяцев назад. */
export const monthStart = (back: number, now = new Date()): Date => new Date(now.getFullYear(), now.getMonth() - back, 1);

/** С первого числа по последнее; у этого месяца — по сегодня: завтрашние дни в расчёт не берут. */
export function monthSpan(back: number, now = new Date()): { from: string; to: string } {
  const first = monthStart(back, now);
  const last = back === 0 ? now : new Date(first.getFullYear(), first.getMonth() + 1, 0);
  return { from: dayKey(first), to: dayKey(last) };
}

/** Месяц целиком: норму ставят на него весь, а не по сегодня. back меньше нуля — вперёд. */
export function wholeMonth(back: number, now = new Date()): { key: string; from: string; to: string } {
  const first = monthStart(back, now);
  const from = dayKey(first);
  return { key: from.slice(0, 7), from, to: dayKey(new Date(first.getFullYear(), first.getMonth() + 1, 0)) };
}

/** «декабрь», а прошлый год — «ноябрь 2025». */
export function monthTitle(back: number, lang: string, now = new Date()): string {
  const at = monthStart(back, now);
  return monthName(at, lang) + (at.getFullYear() === now.getFullYear() ? "" : ` ${at.getFullYear()}`);
}

/** «7–30 ноября», «24 ноября — 3 декабря», один день — «31 декабря»: с каким сроком сравнили. */
export function spanWords(span: { from: string; to: string }, lang: string): string {
  const a = moment(span.from), b = moment(span.to);
  if (!a || !b) return "";
  if (span.from === span.to) return dayMonth(b, lang);
  const same = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  return same ? `${a.getDate()}–${dayMonth(b, lang)}` : `${dayMonth(a, lang)} — ${dayMonth(b, lang)}`;
}

/** Сколько месяцев назад был этот («ГГГГ-ММ»): дальше листать нечего. Не назван — листать нельзя вовсе. */
export function monthsSince(key: string | null | undefined, now = new Date()): number {
  const [year, month] = (key ?? "").split("-").map(Number);
  return year && month ? Math.max(0, (now.getFullYear() - year) * 12 + now.getMonth() + 1 - month) : 0;
}
