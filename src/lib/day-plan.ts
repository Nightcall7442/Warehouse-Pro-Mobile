/**
 * День по частям: что впереди, что отложено, что пройдено.
 *
 * Отдельно от экранов: «Мой день» и «План» показывают одно и то же, и считать
 * это в двух местах — значит однажды показать разное.
 */
import type { Plan } from "../api";
import { moment } from "./dates";
import { wayFrom, type Spot } from "./way";

/** n — место в маршруте: пройденные заняли первые, отложенные уходят в конец. */
export interface Stop { plan: Plan; n: number }
export interface DayPlan { ahead: Stop[]; postponed: Stop[]; passed: Stop[]; total: number }
export type DayPart = "ahead" | "postponed" | "passed";
export type PlanItem =
  | { type: "head"; key: string; part: DayPart; count: number }
  | { type: "visit"; key: string; part: DayPart; stop: Stop; next: boolean; open: boolean; first: boolean; last: boolean };

const when = (p: Plan): number => moment(p.visitedAt)?.getTime() ?? 0;

/** order — номера планов в порядке объезда; кого в нём нет, встаёт после. */
export function dayPlan(plans: readonly Plan[], order: readonly number[] | null = null): DayPlan {
  const passed = plans.filter(p => p.status === "visited").sort((a, b) => when(a) - when(b));
  const postponed = plans.filter(p => p.status === "skipped");
  const ahead = plans.filter(p => p.status !== "visited" && p.status !== "skipped");
  if (order) {
    const place = new Map(order.map((id, i) => [id, i]));
    ahead.sort((a, b) => (place.get(a.id) ?? order.length) - (place.get(b.id) ?? order.length));
  }
  const from = (list: Plan[], before: number): Stop[] => list.map((plan, i) => ({ plan, n: before + i + 1 }));
  return {
    passed: from(passed, 0),
    ahead: from(ahead, passed.length),
    postponed: from(postponed, passed.length + ahead.length),
    total: plans.length,
  };
}

/** Весь день одной лентой: пройденные, впереди, отложенные. */
export const dayLine = (day: DayPlan): Stop[] => [...day.passed, ...day.ahead, ...day.postponed];

/**
 * Строки экрана. Развёрнута одна точка — та, что выбрали, иначе следующая:
 * кнопки у каждой строки превращали список из десяти магазинов в пять экранов.
 * Пройденные — свежими вперёд: ищут последний визит, а не первый.
 */
export function planRows(day: DayPlan, picked: number | null): PlanItem[] {
  const open = day.ahead.some(s => s.plan.id === picked) ? picked : day.ahead[0]?.plan.id ?? null;
  const part = (name: DayPart, stops: Stop[]): PlanItem[] => stops.length === 0 ? [] : [
    { type: "head", key: `h-${name}`, part: name, count: stops.length },
    ...stops.map((stop, i): PlanItem => ({
      type: "visit", key: `v-${stop.plan.id}`, part: name, stop,
      next: name === "ahead" && i === 0, open: name === "ahead" && stop.plan.id === open,
      first: i === 0, last: i === stops.length - 1,
    })),
  ];
  return [...part("ahead", day.ahead), ...part("postponed", day.postponed), ...part("passed", [...day.passed].reverse())];
}

/** Номера планов «сначала ближайшие». Магазины без точки на карте не попадают: их место неизвестно. */
export function nearestOrder(stops: readonly Stop[], me: Spot, spotOf: (p: Plan) => Spot | null): number[] {
  return wayFrom(stops.flatMap(s => { const at = spotOf(s.plan); return at ? [{ item: s.plan.id, at }] : []; }), me);
}
