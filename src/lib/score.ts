import type { AgentKpiData } from "../api";

/** Мерить ли человека: ни визитов в плане, ни заказов — это «нет данных», а не двойка. */
export const hasScore = (k: Pick<AgentKpiData, "orderCount" | "totalPlans">): boolean => k.orderCount > 0 || k.totalPlans > 0;
