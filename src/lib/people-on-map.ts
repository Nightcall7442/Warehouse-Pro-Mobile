/** Кто где: каждый сотрудник со своей последней точкой — и те, от кого за сутки не пришло ничего. */
import type { AgentLocation, AgentSummary } from "../api";
import { moment } from "./dates";
import { seenOf, type Seen } from "./team";
import { dots } from "./text";

type Translate = (ru: string, uz: string) => string;

export interface OnMap {
  id: number;
  name: string | null;
  /** null — за сутки телефон не прислал ни одной точки. */
  seen: Seen | null;
  place: { lat: number; lng: number; accuracy: number | null } | null;
  /** Телефон сам пометил координаты подменёнными. */
  mocked: boolean;
}

/**
 * Список людей и список точек — вместе.
 *
 * Экран строился по одним точкам: у кого слежение выключено, того на нём
 * просто не было, и «всего 4» при шести агентах читалось как «все на месте».
 * А мерчендайзер, наоборот, есть только в точках.
 */
export function peopleOnMap(agents: readonly AgentSummary[] | undefined, points: readonly AgentLocation[] | undefined, now = Date.now()): OnMap[] {
  const people = new Map<number, OnMap>();
  for (const a of agents ?? []) people.set(a.id, { id: a.id, name: a.name, seen: null, place: null, mocked: false });
  for (const p of points ?? []) {
    const lat = Number(p.lat), lng = Number(p.lng);
    // Ноль-ноль — не место, а приёмник, который себя ещё не нашёл.
    const known = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);
    people.set(p.agentId, {
      id: p.agentId,
      name: p.agentName ?? people.get(p.agentId)?.name ?? null,
      seen: seenOf(p, now),
      place: known ? { lat, lng, accuracy: p.accuracy == null || p.accuracy === "" ? null : Number(p.accuracy) } : null,
      mocked: p.mocked === true,
    });
  }
  // Внутри групп — по имени, а не по времени: список обновляется сам, и строка
  // не должна уезжать из-под пальца.
  const rank = (p: OnMap) => (p.seen?.online ? 0 : p.seen ? 1 : 2);
  return [...people.values()].sort((a, b) => rank(a) - rank(b) || (a.name ?? "").localeCompare(b.name ?? "", "ru") || a.id - b.id);
}

/** «только что», «12 мин назад», «3 ч назад». */
export function agoWords(at: string, now: number, t: Translate): string {
  const min = Math.floor((now - (moment(at)?.getTime() ?? now)) / 60_000);
  if (min < 1) return t("только что", "hozirgina");
  if (min < 60) return t(`${min} мин назад`, `${min} daqiqa oldin`);
  return t(`${Math.floor(min / 60)} ч назад`, `${Math.floor(min / 60)} soat oldin`);
}

/** Подпись под именем в подсказке карты. */
export function markWords(p: OnMap, now: number, t: Translate): string {
  if (!p.seen) return "";
  return dots(
    p.seen.online ? t("на связи", "aloqada") : null,
    agoWords(p.seen.at, now, t),
    p.seen.battery === null ? null : t(`заряд ${p.seen.battery}%`, `quvvat ${p.seen.battery}%`),
    p.mocked && t("точка подменена", "nuqta almashtirilgan"),
  );
}
