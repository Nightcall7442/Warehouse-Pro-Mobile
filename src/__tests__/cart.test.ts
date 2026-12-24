/**
 * Корзина внутри выбора товара: «− n +» в списке, скан прибавляет единицу,
 * итог внизу окна. Было: товар клался с количеством 1, менять его можно
 * было только закрыв окно, — двадцать позиций означали двадцать открытий.
 */
import { readFileSync } from "fs";
import { bumpLine, findScanned, cartSummary, stepDown, stepUp, type CartLine } from "../lib/cart";

const p = { id: 7, name: "Печенье", unitPrice: "12000", available: "50", unit: "pcs", code: "A-1", barcode: "4870001234567" };

describe("bumpLine", () => {
  it("первый плюс заводит строку, следующие прибавляют, минус до нуля убирает", () => {
    let lines: CartLine[] = [];
    lines = bumpLine(lines, p, 1);
    expect(lines).toEqual([expect.objectContaining({ productId: 7, quantity: "1", unitPrice: 12000, available: 50 })]);
    lines = bumpLine(lines, p, 1);
    expect(lines[0].quantity).toBe("2");
    lines = bumpLine(lines, p, -1);
    lines = bumpLine(lines, p, -1);
    expect(lines).toEqual([]);
  });

  it("минус на товар, которого нет в корзине, ничего не делает", () => {
    expect(bumpLine([], p, -1)).toEqual([]);
  });

  it("не трогает соседние строки и их скидки", () => {
    const other: CartLine = { productId: 1, name: "Сок", unitPrice: 8000, quantity: "3", discount: "10", available: 5 };
    const lines = bumpLine([other], p, 1);
    expect(lines[0]).toBe(other);
    expect(lines).toHaveLength(2);
  });
});

describe("findScanned", () => {
  const catalog = [p, { id: 8, name: "Сок", unitPrice: "8000", available: "5", code: "B-2", barcode: null }];
  it("по штрих-коду поставщика и по коду товара, без регистра и пробелов", () => {
    expect(findScanned(catalog, "4870001234567")?.id).toBe(7);
    expect(findScanned(catalog, " b-2 ")?.id).toBe(8);
    expect(findScanned(catalog, "0000")).toBeUndefined();
    // Пустое чтение — не «первый товар без штрих-кода».
    expect(findScanned(catalog, "  ")).toBeUndefined();
  });

  it("ноль впереди: iPhone его отбрасывает, Excel теряет — товар тот же", () => {
    const upc = { id: 9, name: "Кола", unitPrice: "1", code: "K", barcode: "0012000001291" };
    const eight = { id: 10, name: "Жвачка", unitPrice: "1", code: "G", barcode: "1234565" };
    expect(findScanned([upc, eight], "012000001291")?.id).toBe(9);
    expect(findScanned([{ ...upc, barcode: "12000001291" }], "0012000001291")?.id).toBe(9);
    expect(findScanned([upc, eight], "01234565")?.id).toBe(10);
  });

  it("короткие складские коды нулями различаются", () => {
    const list = [{ id: 1, name: "a", code: "001" }, { id: 2, name: "b", code: "01" }, { id: 3, name: "c", barcode: "0099" }];
    expect(findScanned(list, "01")?.id).toBe(2);
    expect(findScanned(list, "99")).toBeUndefined();
  });

  it("штрих-код важнее своего кода: совпасть могут цифры разных товаров", () => {
    expect(findScanned([{ id: 1, name: "a", code: "4870001234567" }, { id: 2, name: "b", barcode: "4870001234567" }], "4870001234567")?.id).toBe(2);
  });
});

describe("cartSummary", () => {
  it("считает позиции и сумму со скидкой по строке", () => {
    const lines: CartLine[] = [
      { productId: 1, name: "a", unitPrice: 1000, quantity: "2", discount: "0", available: null },
      { productId: 2, name: "b", unitPrice: 500, quantity: "4", discount: "50", available: null },
    ];
    expect(cartSummary(lines)).toEqual({ count: 2, total: 3000 });
    expect(cartSummary([])).toEqual({ count: 0, total: 0 });
  });
});

describe("экран выбора товара", () => {
  const src = readFileSync("app/order/new.tsx", "utf-8");
  it("степпер у добавленного, итог с «Готово», камера рядом с поиском", () => {
    expect(src).toContain("testID={`stepper-plus-${p.id}`}");
    expect(src).toContain("testID={`stepper-minus-${p.id}`}");
    expect(src).toContain('testID="picker-summary"');
    expect(src).toContain('testID="picker-done"');
    expect(src).toContain('testID="picker-scan"');
    expect(src).toContain("onBarcodeScanned={onScanned}");
    // Одна коробка в кадре — один плюс: поведение проверяет scan-gate.test.ts.
    expect(src).toContain("const onScanned = useScanGate(");
  });
});

describe("цели касания", () => {
  it("на шаге состава у количества есть «−» и «+»", () => {
    const src = readFileSync("app/order/new.tsx", "utf-8");
    expect(src).toContain("testID={`line-minus-${line.productId}`}");
    expect(src).toContain("testID={`line-plus-${line.productId}`}");
  });

  it("«−» не уводит ниже единицы — убрать строку есть крестик; вес в полкило от «−» не растёт", () => {
    expect(["3", "2.5", "1", "0.5", ""].map(stepDown)).toEqual(["2", "2", "1", "0.5", ""]);
    expect(["3", "2.5", "0.5", ""].map(stepUp)).toEqual(["4", "3", "1", "1"]);
  });

  it("ни одной кнопки меньше 40 точек без hitSlop", () => {
    const { readdirSync, statSync } = require("fs") as typeof import("fs");
    const walk = (dir: string): string[] => readdirSync(dir).flatMap(e => {
      const full = `${dir}/${e}`;
      if (statSync(full).isDirectory()) return e === "__tests__" || e === "node_modules" ? [] : walk(full);
      return full.endsWith(".tsx") ? [full] : [];
    });
    const files = [...walk("app"), ...walk("src")];
    const offenders: string[] = [];
    for (const f of files) {
      const s = readFileSync(f, "utf-8");
      for (const m of s.matchAll(/<(TouchableOpacity|Pressable|PressableScale)\b/g)) {
        const at = m.index ?? 0;
        const tag = s.slice(at, s.indexOf(">", at + 1));
        const w = /width:\s*(\d+)/.exec(tag); const h = /height:\s*(\d+)/.exec(tag);
        const small = (w && Number(w[1]) < 40) || (h && Number(h[1]) < 40);
        if (small && !tag.includes("hitSlop")) offenders.push(`${f}:${s.slice(0, at).split("\n").length}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
