import { readFileSync } from "fs";
import { join } from "path";

/**
 * Два места, где данные портились молча.
 *
 * Обе находки объединяет одно: приложение не сообщало ни о чём. Ни ошибки, ни
 * подсветки, ни записи в журнале — человек узнавал о потере позже и в другом
 * месте, где связать её с причиной уже нельзя.
 */

const root = join(__dirname, "..", "..");

describe("Дробное количество в правке заказа", () => {
  // Окно разложено на два файла: разбор числа в одном, само поле — в другом.
  const src = ["OrderEditModal.tsx", "OrderEditRow.tsx"].map(f => readFileSync(join(root, "src", "components", "order", f), "utf8")).join("\n");

  test("количество не разбирается через parseInt", () => {
    /**
     * parseInt("12.5") === 12. Любая правка заказа молча округляла дробный
     * вес вниз, «плюс» давал 13, «минус» 11. Сервер дробное принимает, а
     * экран оформления даже приводит запятую к точке: создать 12.5 кг можно,
     * а открыть и сохранить тот же заказ — нельзя без потери.
     */
    const lines = src.split("\n").filter(l => /parseInt\s*\(/.test(l) && !/^\s*(\/\/|\*)/.test(l));
    if (lines.length > 0) {
      throw new Error("parseInt вернулся в правку количества:\n  " + lines.map(l => l.trim()).join("\n  "));
    }
  });

  test("поле хранит набранный текст, а не только число", () => {
    // Без этого дробь не набрать в принципе: поле показывало String(число),
    // и «12.» превращалось в NaN ещё до того, как наберут цифру после точки.
    expect(src).toContain("qtyText");
    expect(src).toMatch(/value=\{item\.qtyText\}/);
    // Запятая с русской раскладки приводится к точке.
    expect(src).toMatch(/replace\(",", "\."\)/);
  });

  test("клавиатура позволяет ввести точку", () => {
    expect(src).toMatch(/keyboardType="decimal-pad"/);
  });
});

describe("Заказ из каталога", () => {
  // Быстрого заказа на одну позицию больше нет: корзина ведёт на экран заказа,
  // у которого своя очередь офлайна (см. catalog-cart.test).
  test("каталог не создаёт заказ сам", () => {
    const src = readFileSync(join(root, "app", "(tabs)", "catalog.tsx"), "utf8");
    expect(src).not.toContain("createOrder(");
    expect(src).toContain("useCartStore");
  });
});
