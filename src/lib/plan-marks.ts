import type { QueryClient } from "@tanstack/react-query";
import type { NoOrderChoice, Plan } from "../api";

/** Отметка — в список на экране сразу: перечитывание идёт следом, и без этого визит секунду выглядит нетронутым. */
export function markInPlans(qc: QueryClient, planId: number, status: Plan["status"], choice?: NoOrderChoice): void {
  const visitedAt = status === "visited" ? new Date().toISOString() : undefined;
  qc.setQueriesData<Plan[]>({ queryKey: ["plans"] }, old =>
    Array.isArray(old) ? old.map(p => (p.id === planId ? { ...p, status, visitedAt, ...choice } : p)) : old);
}
