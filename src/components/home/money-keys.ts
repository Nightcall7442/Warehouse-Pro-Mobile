/** Запросы денежных строк главной — для «потянуть, чтобы обновить». */
export const MONEY_KEYS = [["myCash"], ["van"], ["myDebts"], ["receivablesAging"]] as const;

/** Запросы сводки фирмы: день, продажи, открытые и последние заказы. */
export const OVERVIEW_KEYS = [["dashboardKpis"], ["dashboardTrends"], ["dashboardStatus"], ["dashboardActivity"]] as const;

/** Запросы блока «Ждёт вашего решения». */
export const DECISION_KEYS = [["companyOrders"], ["orderCounts"], ["returns"], ["expirySummary"]] as const;
