/**
 * Каталог для показа: порядок, поиск и категории.
 *
 * Было: строка поиска искалась целиком («кола 1,5» не находила «Coca-Cola кола
 * ПЭТ 1,5 л»), «ёлка» и «елка» были разными словами, а то, чего на складе нет,
 * стояло вперемешку с тем, что можно продать.
 */
import type { Product } from "../api";
import { ALL_GOODS, SELL_FIRST, goodsCategories, pickGoods, prepareGoods } from "../lib/goods";

const p = (id: number, name: string, over: Partial<Product> = {}): Product => ({ id, name, unitPrice: "1000", available: "5", ...over } as Product);
const names = (list: Product[]) => list.map(x => x.name);
const LIVE = { price: "900", endsOn: "2099-01-01" };

describe("порядок", () => {
  it("продать первым → есть на складе или неизвестно → чего нет; внутри — как прислал сервер", () => {
    const goods = prepareGoods([
      p(1, "Айран", { available: "0" }), p(2, "Батон"), p(3, "Вода", { available: null }),
      p(4, "Кефир", { markdown: LIVE }), p(5, "Молоко", { markdown: LIVE, available: "0" }), p(6, "Чай", { available: "0.000" }),
    ]);
    expect(names(goods.map(g => g.product))).toEqual(["Кефир", "Батон", "Вода", "Айран", "Молоко", "Чай"]);
    // Уценку без остатка первой не предлагают: продать нечего.
    expect(names(pickGoods(goods, "", SELL_FIRST))).toEqual(["Кефир"]);
  });

  it("кончившаяся уценка места не даёт", () => {
    const goods = prepareGoods([p(1, "Айран"), p(2, "Кефир", { markdown: { price: "900", endsOn: "2020-01-01" } })]);
    expect(names(goods.map(g => g.product))).toEqual(["Айран", "Кефир"]);
    expect(pickGoods(goods, "", SELL_FIRST)).toEqual([]);
  });
});

describe("поиск", () => {
  const goods = prepareGoods([
    p(1, "Coca-Cola кола ПЭТ 1,5 л", { code: "WTR-0115", barcode: "0012345678905", category: "Напитки" }),
    p(2, "Мёд липовый", { category: "Бакалея" }),
    p(3, "Чай зелёный", { category: "Бакалея" }),
  ]);
  it.each([
    ["кола 1,5", ["Coca-Cola кола ПЭТ 1,5 л"]],
    ["1,5 COCA", ["Coca-Cola кола ПЭТ 1,5 л"]],
    ["wtr-01", ["Coca-Cola кола ПЭТ 1,5 л"]],
    ["мед", ["Мёд липовый"]],
    ["зелёный", ["Чай зелёный"]],
    ["зеленый чай", ["Чай зелёный"]],
    ["бакалея", ["Мёд липовый", "Чай зелёный"]],
    ["кола мёд", []],
    ["   ", ["Coca-Cola кола ПЭТ 1,5 л", "Мёд липовый", "Чай зелёный"]],
  ])("«%s»", (typed, found) => { expect(names(pickGoods(goods, typed))).toEqual(found); });

  it("штрих-код находится и с ведущими нулями, и без них — в базе и в поиске", () => {
    const stored = ["0012345678905", "012345678905", "12345678905"];
    for (const barcode of stored) for (const code of stored) expect([barcode, code, pickGoods(prepareGoods([p(1, "Вода", { barcode })]), code).length]).toEqual([barcode, code, 1]);
    // Короткие числа — не код: «007» ищут как написано.
    expect(names(pickGoods(prepareGoods([p(1, "Агент 007"), p(2, "Масло 7")]), "007"))).toEqual(["Агент 007"]);
  });
});

it("категории: без повторов из-за регистра и пробелов, по алфавиту, пустых нет", () => {
  const goods = prepareGoods([p(1, "а", { category: "Напитки" }), p(2, "б", { category: " напитки " }), p(3, "в", { category: "Бакалея" }), p(4, "г", { category: null } as never), p(5, "д", { category: "  " })]);
  const chips = goodsCategories(goods);
  expect(chips.map(c => c.label)).toEqual(["Бакалея", "Напитки"]);
  expect(names(pickGoods(goods, "", chips[1].key))).toEqual(["а", "б"]);
  expect(pickGoods(goods, "", ALL_GOODS)).toHaveLength(5);
});
