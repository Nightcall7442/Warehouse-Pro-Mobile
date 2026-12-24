/** Зарплата команды: начислено, выдано, осталось — по человеку и по всем. */
import type { SalaryRow, TeamPayout } from "../api";
import { roleOrder } from "./roles";

export interface SalaryLine { id: number; name: string; role: string; earned: number; /** Выдачи не загрузились — null: ноль означал бы «не платили». */ given: number | null; left: number }

export function salaryLines(rows: readonly SalaryRow[], payouts: readonly TeamPayout[] | undefined): SalaryLine[] {
  const given = new Map<number, number>();
  for (const p of payouts ?? []) given.set(p.userId, (given.get(p.userId) ?? 0) + (Number(p.amount) || 0));
  return rows
    .map(r => {
      const paid = payouts ? given.get(r.agentId) ?? 0 : null;
      return { id: r.agentId, name: r.agentName, role: r.role, earned: r.totalSalary, given: paid, left: paid === null ? r.totalSalary : r.totalSalary - paid };
    })
    .sort((a, b) => b.left - a.left || roleOrder(a.role) - roleOrder(b.role) || a.name.localeCompare(b.name, "ru"));
}

/**
 * Остаток — сумма недоданного каждому, а не «начислено минус выдано»: лишнее,
 * выданное одному, чужой долг не гасит.
 */
export function salaryTotals(rows: readonly SalaryRow[], payouts: readonly TeamPayout[] | undefined): { earned: number; given: number | null; left: number } {
  const lines = salaryLines(rows, payouts);
  return {
    earned: lines.reduce((acc, l) => acc + l.earned, 0),
    given: payouts ? payouts.reduce((acc, p) => acc + (Number(p.amount) || 0), 0) : null,
    left: lines.reduce((acc, l) => acc + Math.max(0, l.left), 0),
  };
}
