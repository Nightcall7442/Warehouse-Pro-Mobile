/**
 * Визиты команды на день — по людям.
 *
 * Группа — номер сотрудника, а не имя: двое Рустамов складывались в одного.
 * Места в маршруте те же, что видит сам агент (lib/day-plan): «третий по
 * маршруту» у него и у супервайзера — один магазин.
 */
import type { Plan, Visitor } from "../api";
import type { Lang } from "../i18n";
import { dayKey, dayMonth, daysAgo } from "./dates";
import { dayLine, dayPlan, type Stop } from "./day-plan";
import { dayChoices, type DayChoice } from "./promised-delivery";

export interface PersonDay {
  id: number;
  name: string;
  stops: Stop[];
  total: number;
  done: number;
  postponed: number;
  /** Последний закрытый визит; пусто — ещё ни одного. */
  lastAt: string | null;
}

export type TeamRow =
  | { type: "person"; key: string; person: PersonDay; open: boolean; first: boolean; last: boolean }
  | { type: "visit"; key: string; stop: Stop; last: boolean }
  | { type: "head"; key: string; count: number }
  | { type: "free"; key: string; person: Visitor; first: boolean; last: boolean };

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "ru");

export function peopleOfDay(plans: readonly Plan[], nameless: (id: number) => string): PersonDay[] {
  const mine = new Map<number, Plan[]>();
  for (const p of plans) {
    const id = p.agentId ?? 0;
    const list = mine.get(id);
    if (list) list.push(p); else mine.set(id, [p]);
  }
  return [...mine].map(([id, list]) => {
    const day = dayPlan(list);
    return {
      id, name: list.find(p => p.agentName)?.agentName ?? nameless(id), stops: dayLine(day),
      total: day.total, done: day.passed.length, postponed: day.postponed.length, lastAt: day.passed.at(-1)?.plan.visitedAt ?? null,
    };
  }).sort(byName);
}

/** Кому на этот день ничего не назначено. */
export const freeOfDay = (people: readonly PersonDay[], visitors: readonly Visitor[]): Visitor[] => {
  const busy = new Set(people.map(p => p.id));
  return visitors.filter(v => !busy.has(v.id)).sort(byName);
};

/** Строки списка: команда одной карточкой, раскрытый сотрудник — со своими визитами под именем, ниже — кто без визитов. */
export function teamRows(people: readonly PersonDay[], free: readonly Visitor[], open: ReadonlySet<number>): TeamRow[] {
  const rows: TeamRow[] = [];
  people.forEach((person, i) => {
    const end = i === people.length - 1;
    const shown = open.has(person.id);
    rows.push({ type: "person", key: `p-${person.id}`, person, open: shown, first: i === 0, last: end && !shown });
    if (shown) person.stops.forEach((stop, n) => rows.push({ type: "visit", key: `v-${stop.plan.id}`, stop, last: end && n === person.stops.length - 1 }));
  });
  if (free.length > 0) {
    rows.push({ type: "head", key: "free", count: free.length });
    free.forEach((person, i) => rows.push({ type: "free", key: `f-${person.id}`, person, first: i === 0, last: i === free.length - 1 }));
  }
  return rows;
}

/** Менять можно только назначенное и с сегодняшнего дня: отмеченное и прошедшее — история, из неё считают выполнение. */
export const canChange = (plan: Plan, day: string, today: string): boolean => plan.status === "planned" && day >= today;

/** День из «2026-12-24» — по часам телефона, без перевода в Гринвич. */
export function dayDate(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Через n дней (назад — минус). По календарю, а не прибавкой суток. */
export const shiftDay = (day: string, n: number): string => dayKey(daysAgo(-n, dayDate(day)));

/** Неделя, в которой этот день: с понедельника. */
export function weekOf(day: string): string[] {
  const back = (dayDate(day).getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => shiftDay(day, i - back));
}

const AHEAD = 14;

/**
 * На какие дни предлагать визит: две недели с сегодняшнего. Открыт день дальше —
 * дни вокруг него: визит пятнадцатого января было бы не перенести на шестнадцатое.
 */
export function visitDays(today: string, around: string, lang: Lang): DayChoice[] {
  if (around <= shiftDay(today, AHEAD - 4)) return dayChoices(dayDate(today), AHEAD, lang);
  return Array.from({ length: AHEAD }, (_, i) => {
    const date = shiftDay(around, i - 3);
    return { date, label: dayMonth(dayDate(date), lang) };
  });
}

export type VisitState = "visited" | "postponed" | "ahead" | "missed";

/** Прошёл день, а визит не закрыт, — его не было, как бы он ни назывался вчера. */
export function visitState(plan: Plan, day: string, today: string): VisitState {
  if (plan.status === "visited") return "visited";
  if (day < today) return "missed";
  return plan.status === "skipped" ? "postponed" : "ahead";
}
