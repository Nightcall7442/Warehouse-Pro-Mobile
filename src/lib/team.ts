/** Команда глазами директора: день каждого агента, собранный из четырёх ответов сервера. */
import type { AgentDay, AgentLocation, Employee, Plan } from "../api";

/** Точка свежее десяти минут — человек на связи: телефон шлёт её чаще. */
const ONLINE_MS = 10 * 60_000;

export interface Seen { at: string; online: boolean; battery: number | null }

/** Когда телефон человека отзывался в последний раз. */
export function seenOf(point: AgentLocation | undefined, now = Date.now()): Seen | null {
  if (!point) return null;
  const at = point.at ?? point.createdAt;
  const ms = Date.parse(at);
  if (!Number.isFinite(ms)) return null;
  return { at, online: now - ms < ONLINE_MS, battery: point.batteryLevel ?? null };
}

export interface AgentToday {
  id: number;
  name: string;
  phone: string | null;
  /** Ответ не пришёл — null: «заказов нет» без связи было бы неправдой. */
  orders: number | null;
  sum: number;
  /** Маршрута на сегодня нет или он не приехал — null. */
  visits: { done: number; all: number } | null;
  seen: Seen | null;
}

/**
 * Больше ста визитов за раз сервер не отдаёт. Обрезанный список занизил бы
 * счёт каждому, кто в него не вошёл, — тогда визитов не показываем вовсе.
 */
const PLANS_CAP = 100;

export function teamToday(input: {
  people: readonly Employee[];
  days: readonly AgentDay[] | undefined;
  plans: readonly Plan[] | undefined;
  points: readonly AgentLocation[] | undefined;
  now?: number;
}): AgentToday[] {
  const days = new Map(input.days?.map(d => [d.agentId, d]));
  const points = new Map(input.points?.map(p => [p.agentId, p]));
  const plans = new Map<number, { done: number; all: number }>();
  const whole = input.plans !== undefined && input.plans.length < PLANS_CAP;
  if (whole) for (const p of input.plans ?? []) {
    if (p.agentId === undefined) continue;
    const v = plans.get(p.agentId) ?? { done: 0, all: 0 };
    v.all += 1;
    if (p.status === "visited") v.done += 1;
    plans.set(p.agentId, v);
  }
  return input.people
    .filter(e => e.role === "agent" && e.status === "active")
    .map(e => {
      const day = days.get(e.id);
      return { id: e.id, name: e.name, phone: e.phone, orders: input.days ? Number(day?.orderCount) || 0 : null, sum: Number(day?.totalValue) || 0, visits: plans.get(e.id) ?? null, seen: seenOf(points.get(e.id), input.now) };
    })
    // Кто больше продал — выше; у кого пусто, те по алфавиту.
    .sort((a, b) => b.sum - a.sum || a.name.localeCompare(b.name, "ru"));
}

/** Итог дня по всем: сколько на связи, сколько точек пройдено. */
export function dayTotals(team: readonly AgentToday[]) {
  return team.reduce((acc, a) => ({
    online: acc.online + (a.seen?.online ? 1 : 0),
    done: acc.done + (a.visits?.done ?? 0),
    all: acc.all + (a.visits?.all ?? 0),
    orders: acc.orders + (a.orders ?? 0),
    sum: acc.sum + a.sum,
  }), { online: 0, done: 0, all: 0, orders: 0, sum: 0 });
}
