/**
 * Куда ведёт нажатие на push (lib/push-target).
 *
 * Сервер слал курьеру «delivery», офису — «order», а телефон ждал
 * «order.assigned» и «order.created»: нажатие открывало главную. Нарочная
 * поломка: вернуть прежний разбор — падают «delivery», «order» и «salary.paid».
 */
import { readFileSync } from "node:fs";
import { pushTarget } from "../lib/push-target";

describe("куда ведёт нажатие на push", () => {
  it.each([
    [{ type: "order.assigned", orderId: 5 }, "/(tabs)/deliveries"],
    // Сервер прежней версии и уведомления, уже лежащие в шторке.
    [{ type: "delivery", orderId: 5 }, "/(tabs)/deliveries"],
    [{ type: "order.delivered", orderId: 5 }, "/order/5"],
    [{ type: "order.failed" }, "/(tabs)/deliveries"],
    [{ type: "order.status_changed", orderId: "7" }, "/order/7"],
    [{ type: "order", orderId: 9 }, "/order/9"],
    [{ type: "order" }, "/(tabs)/orders"],
    [{ type: "salary.paid" }, "/salary"],
    [{ type: "что-то новое" }, null],
    [{ type: "order.delivered", orderId: "../x" }, "/(tabs)/deliveries"],
    [undefined, null],
  ])("%j → %s", (data, target) => {
    expect(pushTarget(data as Record<string, unknown> | undefined)).toBe(target);
  });

  it("хук уведомлений берёт путь отсюда", () => {
    const src = readFileSync("src/hooks/usePushNotifications.ts", "utf8");
    expect(src).toContain("pushTarget(response.notification.request.content.data");
  });
});
