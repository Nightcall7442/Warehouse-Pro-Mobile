/**
 * Каталог, новый заказ, магазины — три экрана, которыми агент пользуется весь
 * день.
 *
 * Обработчик аппаратной «назад» они получили раньше, а сами остались
 * неразобранными. Здесь стерегутся четыре вещи, найденные при разборе.
 */
const fs = require("node:fs") as typeof import("node:fs");
const path = require("node:path") as typeof import("node:path");

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.resolve(ROOT, rel), "utf8");

describe("каталог", () => {
  const src = read("app/(tabs)/catalog.tsx");


  it("остаток не печатается строкой из базы", () => {
    // Было «1250.000 кг»: DECIMAL приходит строкой, и агент у полки читал
    // владельцу три нуля после запятой.
    expect(src).not.toContain("{product.available} {unitLabel");
    expect(read("src/components/goods/good-words.ts")).toContain("formatQty(stock)");
  });
});

describe("новый заказ", () => {
  const src = read("app/order/new.tsx");

  it("клавиатура не закрывает поля", () => {
    // Примечание стоит в самом низу последнего шага: без обёртки клавиатура
    // накрывала его вместе с кнопкой «Подтвердить заказ».
    // Проверяется КОРЕНЬ экрана, а не наличие слова в файле: первая версия
    // этой проверки искала подстроку и проходила с вырезанным открывающим
    // тегом — слово оставалось в закрывающем и в импорте.
    const at = src.indexOf("  return (");
    expect(at).toBeGreaterThan(0);
    const rootTag = src.slice(at, at + 700);
    expect(rootTag).toContain("<KeyboardSpace");
    expect(src).toContain("</KeyboardSpace>");
  });

  // Мелкие кнопки, расширенные под палец, — общее правило всех экранов: cart.test.ts, «цели касания».
});

describe("магазины", () => {
  const src = read("app/(tabs)/shops.tsx");

  it("район — отбор на том же экране, а не экран внутри вкладки", () => {
    // Заход в территорию был сменой состояния со своей стрелкой, о которой
    // система не знала: «назад» уводила с вкладки, а из первой закрывала
    // приложение. Теперь второго вида нет — и перехватывать «назад» незачем.
    // Поиск при этом идёт по всем магазинам: см. shops-list.test.tsx.
    expect(src).not.toContain("BackHandler");
    expect(src).not.toContain("selectedTerritory");
    expect(src).toContain("<FilterChips");
  });

  it("поверх списка — только шторки: они закрываются системной «назад» сами", () => {
    expect(src).not.toMatch(/<Modal\b/);
    expect(read("src/components/shops/ShopSheets.tsx")).toContain("<Sheet");
    expect(read("src/components/kit/Sheet.tsx")).toContain('BackHandler.addEventListener("hardwareBackPress"');
  });
});
