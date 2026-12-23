/** Ответы, которых ждут экраны офиса: ничего не случилось. Двойник api на незнакомое отвечает [] — здесь ждут объектов. */
export const CALM = {
  getDashboardKpis: { todayOrders: 0, todayRevenue: 0, yesterdayOrders: 0, yesterdayRevenue: 0, activeAgents: 0, totalStock: 0, customerDebt: 0, grossMargin: 0, deliveredToday: 0, deliveryPending: 0 },
  getCompanyOrders: { data: [], total: 0 },
  getOrderCounts: { pendingCount: 0, newCount: 0, processingCount: 0, shippedCount: 0, awaitingMoneyCount: 0, deliveredCount: 0, cancelledCount: 0, returnedCount: 0 },
  getReturns: { data: [], total: 0 },
  getExpirySummary: { riskCount: 0, riskSale: 0, expiredCount: 0, expiredSale: 0 },
  getPlanForecast: { month: "2026-12", today: "2026-12-24", days: { passed: 21, total: 27, left: 6 }, early: false, company: { fact: 0, plan: null, forecast: 0, forecastPct: null, needPerDay: null, tone: "none" }, agents: [] },
} as const;

export function officeAnswers(api: Record<string, jest.Mock>): void {
  for (const [name, value] of Object.entries(CALM)) api[name].mockReset().mockResolvedValue(value);
}
