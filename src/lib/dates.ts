/**
 * Даты словами — на языке телефона и по его часам.
 *
 * Сервер пишет время по Гринвичу. Отрезать от строки первые десять знаков и
 * сравнить с сегодняшним числом нельзя: заказ, оформленный в Ташкенте в три
 * часа ночи, у сервера ещё вчерашний, и «сегодня» его теряло.
 */
import { format } from "date-fns/format";
import { parseISO } from "date-fns/parseISO";
import { isValid } from "date-fns/isValid";
import { ru } from "date-fns/locale/ru";
import { uz } from "date-fns/locale/uz";

const words = (lang: string) => ({ locale: lang === "uz" ? uz : ru });

/** Время без пояса: база отдаёт так вычисленные поля, и это Гринвич, а не часы телефона. */
const BARE = /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d(\.\d+)?)?$/;

/** Момент из ответа сервера; не разобрали — null, а не «Invalid Date». */
export function moment(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const at = parseISO(BARE.test(iso) ? iso.replace(" ", "T") + "Z" : iso);
  return isValid(at) ? at : null;
}

export const dayKey = (d: Date): string => format(d, "yyyy-MM-dd");
/** Число по часам телефона; пусто, если даты нет. */
export function localDay(iso: string | null | undefined): string {
  const at = moment(iso);
  return at ? dayKey(at) : "";
}
/** «09:40» */
export function clock(iso: string | null | undefined): string {
  const at = moment(iso);
  return at ? format(at, "HH:mm") : "";
}
/** Когда записано: «09:40», а если не сегодня — «23 декабря, 09:40». today — из useToday: свой new Date() здесь застыл бы вместе с экраном. */
export function whenAt(iso: string | null | undefined, lang: string, today: string): string {
  const at = moment(iso);
  if (!at) return "";
  return dayKey(at) === today ? clock(iso) : `${dayMonth(at, lang)}, ${clock(iso)}`;
}
/** «23 декабря 2026, 09:40» — там, где год важен: карточка заказа живёт дольше года. */
export function dateTime(iso: string | null | undefined, lang: string): string {
  const at = moment(iso);
  return at ? `${dayMonth(at, lang)} ${at.getFullYear()}, ${format(at, "HH:mm")}` : "";
}
/** «23 декабря» · «23-dekabr»: посреди строки узбекские месяц и день недели тоже с маленькой. */
export const dayMonth = (d: Date, lang: string): string => (lang === "uz" ? format(d, "d-MMMM", words(lang)).toLowerCase() : format(d, "d MMMM", words(lang)));
/** «среда» */
export const dayName = (d: Date, lang: string): string => format(d, "EEEE", words(lang)).toLowerCase();
/** «среда, 23 декабря» */
export const dayLong = (d: Date, lang: string): string => `${dayName(d, lang)}, ${dayMonth(d, lang)}`;
/** «23.12» — под графиком, где словам тесно. */
export const dayNumber = (d: Date): string => format(d, "dd.MM");
/** «декабрь» */
export const monthName = (d: Date, lang: string): string => format(d, "LLLL", words(lang)).toLowerCase();
/** День по часам телефона, back дней назад; полночь, без хвоста времени. */
export function daysAgo(back: number, from = new Date()): Date {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() - back);
}
/** «ср» */
export const dayShort = (d: Date, lang: string): string => format(d, "EEEEEE", words(lang));
