/*
  Рабочий день по Ташкенту — для переноса доставки и плановых дней.

  ── Почему не местное время телефона ────────────────────────────────────────

  Сервер считает день по Ташкенту (UTC+5, перехода на летнее время нет):
  «перенести на завтра» он примет только с завтрашнего ТАШКЕНТСКОГО дня, и
  плановый день заказа (plannedDeliveryDate) записан в нём же. Телефон с
  часовым поясом Москвы или со сбитым поясом после перепрошивки в 22:00
  считал бы «завтра» сегодняшним днём Ташкента — сервер отверг бы перенос, а
  отложенная отметка ушла бы красной строкой.

  Подписи — те же слова, что говорят вслух: «Завтра», «Послезавтра», «Пт 23.10».
*/

import { currentLang, type Lang } from "../i18n";

/** Ташкент: UTC+5 круглый год. */
const OFFSET_MS = 5 * 3_600_000;
const DAY_MS = 86_400_000;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const iso = (d: Date) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

/** Сегодняшний день Ташкента: «2026-10-21». `now` параметром — ради проверок. */
export function businessToday(now: Date = new Date()): string {
  return iso(new Date(now.getTime() + OFFSET_MS));
}

/** День плюс n дней: календарная арифметика в UTC, без поясов. Не день — null. */
export function addDays(day: string, n: number): string | null {
  const m = DAY_RE.exec(day);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + n * DAY_MS);
  return Number.isNaN(d.getTime()) ? null : iso(d);
}

/** Сколько дней от сегодняшнего (Ташкент) до этого: завтра — 1, вчера — −1. Не день — null. */
export function daysFromToday(day: string, now: Date = new Date()): number | null {
  const a = DAY_RE.exec(businessToday(now));
  const b = DAY_RE.exec(day);
  if (!a || !b) return null;
  const from = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
  const to = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
  return Math.round((to - from) / DAY_MS);
}

const pick = (lang: Lang) => (ru: string, uz: string) => (lang === "uz" ? uz : ru);

function weekday(t: (ru: string, uz: string) => string, i: number): string {
  return [
    t("Вс", "Ya"), t("Пн", "Du"), t("Вт", "Se"), t("Ср", "Ch"),
    t("Чт", "Pa"), t("Пт", "Ju"), t("Сб", "Sh"),
  ][i];
}

/**
 * Подпись дня: «Сегодня», «Завтра», «Послезавтра», иначе «Пт 23.10».
 * Не день — как пришло: показать лучше сырую строку, чем ничего.
 */
export function dayLabel(day: string, now: Date = new Date(), lang: Lang = currentLang()): string {
  const t = pick(lang);
  const n = daysFromToday(day, now);
  if (n === null) return day;
  if (n === 0) return t("Сегодня", "Bugun");
  if (n === 1) return t("Завтра", "Ertaga");
  if (n === 2) return t("Послезавтра", "Indinga");
  const m = DAY_RE.exec(day)!;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${weekday(t, d.getUTCDay())} ${m[3]}.${m[2]}`;
}

/** Один день в выборе переноса. */
export interface RescheduleDay {
  date: string;
  label: string;
}

/**
 * Дни, на которые курьер может перенести доставку с экрана: с завтра на
 * неделю вперёд. Сервер принимает до двух недель, но дальше недели курьеру
 * обещать нечего — это уже разговор офиса с магазином.
 */
export const RESCHEDULE_DAYS_ON_PHONE = 7;

export function rescheduleDays(now: Date = new Date(), lang: Lang = currentLang()): RescheduleDay[] {
  const today = businessToday(now);
  const out: RescheduleDay[] = [];
  for (let i = 1; i <= RESCHEDULE_DAYS_ON_PHONE; i++) {
    const date = addDays(today, i)!;
    out.push({ date, label: dayLabel(date, now, lang) });
  }
  return out;
}
