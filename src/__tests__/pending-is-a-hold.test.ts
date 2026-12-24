/**
 * «В ожидании» — это «ждёт офиса», а не «отгружен».
 *
 * Сервер создаёт заказ в pending, когда его должен подтвердить офис (скидка
 * выше порога), и pending стоит ДО «Новый». Диаграмма рисовала его шагом 2 —
 * «В обработке ✓ → [В ожидании] → Доставлен»: читалось как «уже на складе,
 * вот-вот повезут». Агент обещал магазину «завтра привезут», офис скидку
 * отклонял — заказ отменён, магазин обманут. Причину (holdReason) сервер
 * отдавал всегда, экран не показывал.
 *
 * Саму плашку карточки проверяет order-page.test.tsx, строку списка —
 * orders-list.test.tsx.
 */
import { readFileSync } from "node:fs";
import { ORDER_PATH, orderStep } from "../lib/order-stage";

describe("pending", () => {
  it("в пути заказа его нет: ни один шаг ещё не пройден", () => {
    expect(orderStep("pending")).toBeNull();
    expect(ORDER_PATH.map(orderStep)).toEqual([1, 2, 3, 4]);
  });

  it("отменённый и возвращённый тоже никуда не едут", () => {
    expect(["cancelled", "returned", "archived"].map(orderStep)).toEqual([null, null, null]);
  });

  it("причина приходит с сервера полем заказа", () => {
    expect(readFileSync("src/api.ts", "utf8")).toContain("holdReason?: string | null;");
  });
});
