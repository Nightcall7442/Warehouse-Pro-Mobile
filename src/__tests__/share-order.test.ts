/**
 * Ссылка «где мой заказ» для «Поделиться»: нет ссылки — делимся без неё.
 *
 * Сервер отказывает (заказ ждёт подтверждения, закрыт), связи нет или ответ
 * не пришёл за несколько секунд — «Поделиться» карточки заказа всё равно
 * открывается, просто без строки со ссылкой.
 *
 * Нарочная поломка: убери catch в trackingLinkOrNull — падает отказ; убери
 * гонку с таймером — тест ожидания висит до своего тайм-аута.
 */
jest.mock("../api", () => ({ getTrackingLink: jest.fn() }));

import { trackingLinkOrNull, trackingShareText } from "../lib/share-order";

describe("ссылка для магазина", () => {
  it("есть — адрес; отказ сервера или нет связи — null", async () => {
    expect(await trackingLinkOrNull(7, async () => ({ url: "https://app.example.test/t/7.x" }))).toBe("https://app.example.test/t/7.x");
    expect(await trackingLinkOrNull(7, async () => { throw new Error("Ссылку для магазина дают на заказ в работе"); })).toBeNull();
  });

  it("ответ не пришёл вовремя — null, не ждём дальше", async () => {
    const never = () => new Promise<{ url: string }>(() => {});
    expect(await trackingLinkOrNull(7, never, 10)).toBeNull();
  });

  it("текст — на двух языках: язык магазина телефон не знает", () => {
    expect(trackingShareText("ЗК-7")).toBe("Заказ ЗК-7: где он сейчас / Buyurtma ЗК-7: hozir qayerda");
  });
});
