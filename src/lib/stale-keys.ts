/**
 * Что устарело после действия — одной таблицей.
 *
 * Каждый экран перечислял ключи сам и забывал чужие: подтвердили заказ, а на
 * главной он так и ждал решения, пока её не потянут вниз.
 */
import type { QueryKey } from "@tanstack/react-query";
import type { LaneName } from "./send-lane";

/** Заказ создан, подтверждён, отменён, доставлен — всё, что считается по заказам. */
export const ORDER_FIGURES: readonly QueryKey[] = [
  ["myOrders"], ["companyOrders"], ["shopOrders"], ["orderCounts"],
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

/** Доставлено или не довезли: заказ, рейс, касса курьера и долг магазина. */
export const DELIVERY_FIGURES: readonly QueryKey[] = [
  ...ORDER_FIGURES, ["myDeliveries"], ["order"], ["courierKpi"], ["myCash"], ["mySalary"], ["shop"], ["shopLight"], ["shopLights"],
];

/** Продано с машины: заказ родился уже доставленным, товар ушёл из кузова. */
export const SALE_FIGURES: readonly QueryKey[] = [...DELIVERY_FIGURES, ["van"]];

/** Агент собрал долг. */
export const PAYMENT_FIGURES: readonly QueryKey[] = [
  ["myDebts"], ["myCash"], ["myOrders"], ["companyOrders"], ["order"], ["shop"], ["shops"], ["availableShops"], ["receivablesAging"],
  ["agentKpi"], ["shopLight"], ["shopLights"], ["smartAlerts"],
];

/** Визит отмечен или отложен. */
export const VISIT_FIGURES: readonly QueryKey[] = [["plans"], ["supervisorPlans"], ["myQuota"], ["agentKpi"], ["teamDay"], ["shopLight"], ["shopLights"]];

/** Норму поставили, изменили или сняли. */
export const NORM_FIGURES: readonly QueryKey[] = [["salesTargetSummary"], ["planForecast"], ["myQuota"], ["teamAgents"]];

/** Ушло с телефона из очереди — экраны перечитывают своё. */
export const SENT_FIGURES: Record<LaneName, readonly QueryKey[]> = {
  // plans: визит узнаёт о заказе, и «Готово» не спрашивает, почему без него.
  orders: [...ORDER_FIGURES, ["plans"], ["shopLight"], ["shopLights"]],
  deliveries: DELIVERY_FIGURES,
  visits: VISIT_FIGURES,
  shops: SHOP_FIGURES,
  sales: SALE_FIGURES,
  payments: PAYMENT_FIGURES,
};
