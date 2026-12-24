/**
 * Путь заказа: оформлен, готовят, отгружен, доставлен.
 *
 * «Ждёт офиса» в путь не входит: диаграмма рисовала такой заказ отгруженным,
 * агент обещал магазину «завтра привезут», а офис скидку отклонял. Отменённый
 * и возвращённый тоже никуда не идут.
 */
export const ORDER_PATH = ["new", "processing", "shipped", "delivered"] as const;

/** Сколько шагов пройдено, считая нынешний; null — заказ не в пути. */
export function orderStep(status: string): number | null {
  const at = (ORDER_PATH as readonly string[]).indexOf(status);
  return at < 0 ? null : at + 1;
}

/** Состав ещё можно менять: заказ не ушёл к курьеру и не закрыт — то же правило, что у сервера. */
export const canEditOrder = (status: string): boolean => status === "new" || status === "processing" || status === "pending";
