/**
 * Что устарело после действия — одной таблицей.
 *
 * Каждый экран перечислял ключи сам и забывал чужие: подтвердили заказ, а на
 * главной он так и ждал решения, пока её не потянут вниз.
 */
import type { QueryKey } from "@tanstack/react-query";

/** Заказ создан, подтверждён, отменён, доставлен — всё, что считается по заказам. */
export const ORDER_FIGURES: readonly QueryKey[] = [
  ["myOrders"], ["companyOrders"], ["orderCounts"],
  ["dashboardKpis"], ["dashboardTrends"], ["dashboardStatus"], ["dashboardActivity"], ["revenueTrend"],
  ["planForecast"], ["teamDay"], ["teamAgents"], ["myQuota"], ["agentKpi"],
  ["receivablesAging"], ["myDebts"], ["pnl"], ["smartAlerts"],
];

/** Возврат одобрен, отклонён или проведён: проведение двигает склад и долг магазина. */
export const RETURN_FIGURES: readonly QueryKey[] = [
  ["returns"], ["companyOrders"], ["order"], ["products"], ["product"], ["stockValue"],
  ["receivablesAging"], ["myDebts"], ["shop"], ["pnl"], ["dashboardKpis"], ["dashboardTrends"], ["smartAlerts"],
];

/** Магазин изменили: его имя, телефон и место стоят и в плане, и в выборе магазина для заказа. */
export const SHOP_FIGURES: readonly QueryKey[] = [["shop"], ["shops"], ["availableShops"], ["allShops"], ["plans"]];
