import type { MyQuota } from "../api";
import { tt } from "../i18n";

/**
 * Pace maths for the monthly plan card.
 *
 * Kept out of the component file so it can be tested directly, and so that
 * exporting it doesn't cost the card its fast refresh.
 */

/**
 * Число и единица порознь: «118,4» и «млн». У круглого нуля после запятой нет:
 * «150 млн», а не «150,0 млн». До десяти — два знака: «1,45 млн», иначе части
 * долга не складывались в итог над ними.
 */
export function moneyParts(n: number): [value: string, unit: string] {
  if (!Number.isFinite(n) || n <= 0) return ["0", ""];
  const short = (size: number) => {
    const step = n / size < 10 ? 100 : 10;
    // Не toFixed: 1,45 в двоичной записи чуть меньше, и он округлял её вниз.
    return String(Math.round((n / size) * step) / step).replace(".", ",");
  };
  if (n >= 1_000_000_000) return [short(1_000_000_000), tt("млрд", "mlrd")];
  // 999 960 000 округляется до «1000 млн» — это уже миллиард.
  if (n >= 999_950_000) return ["1", tt("млрд", "mlrd")];
  if (n >= 1_000_000) return [short(1_000_000), tt("млн", "mln")];
  if (n >= 999_500) return ["1", tt("млн", "mln")];
  if (n >= 1_000) return [String(Math.round(n / 1_000)), tt("тыс", "ming")];
  return [Math.round(n).toLocaleString("ru"), ""];
}

// Пробел неразрывный: «12,7» в конце строки и «млн» в начале следующей читаются двумя числами.
const joined = ([value, unit]: [string, string]): string => (unit ? value + "\u00a0" + unit : value);

/** Money the agent recognises: 12 400 000 → "12,4 млн". */
export const money = (n: number): string => joined(moneyParts(n));

/** «Сделано из нормы»: единица одна на двоих, если она та же, — «118,4» и «150 млн». */
export function moneyPair(actual: number, target: number): [actual: string, target: string] {
  const a = moneyParts(actual), b = moneyParts(target);
  return [a[1] === b[1] || a[0] === "0" ? a[0] : joined(a), joined(b)];
}

export type QuotaPartKey = "revenue" | "orders" | "visits";
export interface QuotaPart { key: QuotaPartKey; actual: number; target: number; pct: number; weight: number }

/*
  Из чего складывается выполнение нормы: выручка — половина, заказы — 30 %,
  визиты — 20 %.

  ── Что было ────────────────────────────────────────────────────────────────

  Веса не менялись, даже когда супервайзер ставил норму только по выручке:
  заказы и визиты без цели входили нулями, и агент с закрытой нормой читал
  «50 %». Теперь незаданная часть в счёт не идёт, а её вес делится между
  остальными.

  Визиты приходят процентами — и факт, и норма: «78 из 90» это выполнено на
  87 %. Раньше показывали 78: доля от нормы у выручки, а у визитов — нет.
*/
const WEIGHTS: readonly [QuotaPartKey, number][] = [["revenue", 50], ["orders", 30], ["visits", 20]];

/** Только части, по которым норма есть. */
export function quotaParts(quota: MyQuota): QuotaPart[] {
  return WEIGHTS.flatMap(([key, weight]) => {
    const actual = Number(quota[key].actual) || 0, target = Number(quota[key].target) || 0;
    return target > 0 ? [{ key, weight, actual, target, pct: Math.min(100, Math.round((actual / target) * 100)) }] : [];
  });
}

/** Выполнение нормы целиком, 0–100; не задана ни одна часть — null. */
export function quotaOverall(quota: MyQuota): number | null {
  const parts = quotaParts(quota);
  const weight = parts.reduce((sum, p) => sum + p.weight, 0);
  return weight > 0 ? Math.round(parts.reduce((sum, p) => sum + p.pct * p.weight, 0) / weight) : null;
}

interface Pace {
  /** Where the month expects them to be by now, 0–100. */
  expectedPct: number;
  /** Signed distance from that expectation, in percentage points. */
  deltaPts: number;
  daysLeft: number;
  /** Money still owed on the plan. */
  remaining: number;
  /** What that comes to per remaining day. */
  perDay: number;
  status: "ahead" | "onTrack" | "behind" | "done";
}

export function computePace(quota: MyQuota): Pace {
  // В выходной норму не догоняют: с воскресеньями «по столько в день» выходило
  // меньше, чем нужно на самом деле. Прежний сервер рабочих дней не называет.
  const work = quota.workDays?.total ? quota.workDays : undefined;
  const total = work?.total ?? quota.daysTotal, passed = work?.passed ?? quota.daysElapsed;
  const daysLeft = Math.max(0, total - passed);
  const remaining = Math.max(0, quota.revenue.target - quota.revenue.actual);

  // Straight-line expectation: by day 10 of 30 you should be a third of the way.
  const expectedPct = total > 0 ? Math.round((passed / total) * 100) : 0;
  const deltaPts = quota.revenue.pct - expectedPct;

  const status: Pace["status"] =
    remaining === 0 ? "done"
      // A few points either side of the line is noise, not a verdict — orders
      // land in lumps, and flagging every wobble as "behind" teaches agents to
      // ignore the indicator entirely.
      : deltaPts >= 5 ? "ahead"
        : deltaPts <= -10 ? "behind"
          : "onTrack";

  return {
    expectedPct,
    deltaPts,
    daysLeft,
    remaining,
    // With no days left the plan can't be spread any further; the shortfall is
    // simply what it is, and dividing by zero would print Infinity.
    perDay: daysLeft > 0 ? remaining / daysLeft : remaining,
    status,
  };
}
