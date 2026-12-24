import { readFileSync } from "fs";
import { join } from "path";
import { mapUrl, failReason, FAIL_REASONS, FAIL_REASON_MAX } from "../lib/courier-route";
import { offlineOrderTotal } from "../lib/order-money";

/**
 * Второй круг удобства полевых ролей (13.09).
 *
 * Курьер: «выехал по всем» одной кнопкой, причина у «не доставлено», карта
 * по координатам, состав заказа на экране доставки, первая точка маршрута
 * видна без прокрутки. Агент: долги плиткой на главной, остаток в окне
 * выбора товара, отложенные заказы карточками; мерчандайзер без чужих
 * блоков.
 *
 * Чистая часть проверяется вызовом, экранная — по тексту, как в соседних
 * стражах: экран с навигацией, запросами и камерой в тесте не поднять.
 */
const root = join(__dirname, "..", "..");
const read = (...p: string[]) => readFileSync(join(root, ...p), "utf8").replace(/\r\n/g, "\n");

const NEW_ORDER = read("app", "order", "new.tsx");

function must(ok: boolean, why: string): void {
  if (!ok) throw new Error(why);
}

describe("карта по координатам", () => {
  it("есть координаты — маршрут до точки, а не поиск по тексту", () => {
    const url = mapUrl({ shopGpsLat: "41.311", shopGpsLng: "69.279", shopAddress: "ул. Навои, 12" });
    expect(url).toBe("https://yandex.ru/maps/?rtext=~41.311,69.279&rtt=auto");
  });

  it("без координат — адрес с городом; нули и мусор координатами не считаются", () => {
    expect(mapUrl({ shopGpsLat: null, shopGpsLng: null, shopAddress: "ул. Навои, 12", shopCity: "Ташкент" }))
      .toBe(`https://yandex.ru/maps/?text=${encodeURIComponent("ул. Навои, 12, Ташкент")}`);
    expect(mapUrl({ shopGpsLat: "0", shopGpsLng: "0", shopAddress: "адрес" })).toContain("text=");
    expect(mapUrl({ shopGpsLat: "abc", shopGpsLng: "69", shopAddress: "адрес" })).toContain("text=");
  });

  it("нет ни того ни другого — кнопки не будет", () => {
    expect(mapUrl({ shopGpsLat: null, shopGpsLng: null, shopAddress: null })).toBeNull();
  });
});

describe("«не доставлено» — с причиной", () => {
  it("три причины, «другое» — свой текст, пустое — не причина", () => {
    expect(FAIL_REASONS).toEqual(["Магазин закрыт", "Нет денег", "Отказался от товара"]);
    expect(failReason("Нет денег", "")).toBe("Нет денег");
    expect(failReason("other", "  хозяина нет  ")).toBe("хозяина нет");
    expect(failReason("other", "   ")).toBeNull();
    expect(failReason(null, "текст без выбора")).toBeNull();
  });

  it("свой текст не длиннее серверного предела", () => {
    expect(FAIL_REASON_MAX).toBe(500);
    expect(failReason("other", "x".repeat(600))?.length).toBe(500);
  });
});

// Кнопка карты, причина на экране, «выехал по всем», первая точка сразу — courier-route.test.tsx;
// состав заказа у двери — deliver-money.test.tsx.
// Долги на главной агента и главная мерчандайзера — home-by-role.test.tsx.

describe("остаток в окне выбора товара", () => {
  it("остаток стоит рядом с ценой, «+» глохнет на границе", () => {
    must(NEW_ORDER.includes("testID={`picker-stock-${p.id}`}"), "остатка рядом с ценой нет");
    must(NEW_ORDER.includes("const atLimit = stock != null && qty >= stock;"), "граница остатка не считается");
    must(NEW_ORDER.includes("testID={`stepper-plus-${p.id}`} disabled={atLimit}"), "«+» жмётся сверх остатка");
    must(NEW_ORDER.includes("if (added || atLimit) return;"), "первый «+» жмётся при нулевом остатке");
  });

  it("пустая корзина открывает окно сразу", () => {
    must(NEW_ORDER.includes("useState(lines.length === 0)"), "окно выбора не открывается само на пустой корзине");
  });
});

describe("отложенные заказы — карточками", () => {
  it("сумма: названная владельцу, а у старых записей — по строкам", () => {
    const items = [{ unitPrice: 1000, quantity: 3, discount: 10 }];
    expect(offlineOrderTotal({ quotedTotal: 2500, input: { items } })).toBe(2500);
    expect(offlineOrderTotal({ input: { items } })).toBe(2700);
  });
  // Сама карточка очереди: магазин, сумма, причина, кнопки — orders-list.test.tsx.
});
