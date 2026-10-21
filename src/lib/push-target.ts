/*
  Куда ведёт нажатие на push — по типу в data, который ставит сервер.

  Разбор вынесен из хука, чтобы его можно было проверить без нативных
  уведомлений, — и потому что типы разошлись: сервер слал «delivery» (о
  назначении курьеру и переносе дня), «order» (новый заказ офису),
  «order.status_changed» и «salary.paid», а телефон ждал «order.assigned» и
  «order.created», которых сервер не слал вовсе. Нажатие открывало главную,
  и человек искал, о чём было уведомление.

  Сервер теперь шлёт курьеру «order.assigned»; «delivery» принимается ради
  сервера старой версии и уведомлений, уже лежащих в шторке телефона.
*/

export function pushTarget(data: Record<string, unknown> | null | undefined): string | null {
  const type = typeof data?.type === "string" ? data.type : "";
  const raw = data?.orderId;
  const orderId = typeof raw === "number" || (typeof raw === "string" && /^\d+$/.test(raw)) ? String(raw) : null;
  switch (type) {
    case "order.assigned":
    case "delivery":
      return "/(tabs)/deliveries";
    case "order.delivered":
    case "order.failed":
      return orderId ? `/order/${orderId}` : "/(tabs)/deliveries";
    case "order.status_changed":
      return orderId ? `/order/${orderId}` : "/(tabs)/orders";
    case "order.created":
    case "order":
      return orderId ? `/order/${orderId}` : "/(tabs)/orders";
    case "salary.paid":
      return "/salary";
    default:
      return null;
  }
}
