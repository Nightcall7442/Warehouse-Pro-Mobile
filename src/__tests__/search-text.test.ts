/**
 * Узбекское oʻ с разных клавиатур — разные знаки, и «Doʻkon», набранный на
 * телефоне, не находил «Do'kon», заведённый с компьютера: список пуст, магазин
 * «пропал». Проверяется каждый список, где ищут по уже загруженному.
 */
import { finder } from "../lib/search-text";
import { shopFinder } from "../lib/shop-list";
import { findShops } from "../lib/assign-shops";
import { sortDebtors } from "../lib/debtors";
import { findDebts } from "../lib/my-debts";

const TYPED = ["o'tkir", "Oʻtkir", "O’tkir", "o‘tkir", "Oʼtkir", "o`tkir "];

describe("поиск по загруженному списку", () => {
  it("вид апострофа, регистр, «ё» и лишние пробелы не мешают", () => {
    for (const typed of TYPED) expect(finder(typed)("Bozor", "O'tkir do'koni")).toBe(true);
    expect(finder("актер")("Актёр Маркет")).toBe(true);
    expect(finder("оила ")("Магазин «Оила»")).toBe(true);
    expect(finder("али  савдо")("Али Савдо")).toBe(true);
  });

  it("пустая строка подходит под всё, чужое слово — нет, пустые поля не роняют", () => {
    expect(finder("  ")(null)).toBe(true);
    expect(finder("хива")("Ургенч", null, undefined)).toBe(false);
  });

  it("магазины, раздача магазинов, должники и свои долги ищут одинаково", () => {
    const shop = { id: 1, name: "O'tkir do'koni", address: "Bog'ishamol 5", phone: "+998 91 555-10-00" };
    const area = { name: "Xiva", shops: [shop] };
    const debtor = { shopId: 1, shopName: shop.name, agentName: "Nodira G'aniyeva", debt: 100, buckets: { current: 100 } };
    const debt = { id: 1, name: shop.name, address: shop.address, orders: [{ orderNumber: "ORD-0007" }] };
    for (const typed of TYPED) {
      expect(shopFinder(typed)(shop as never)).toBe(true);
      expect(findShops([area] as never, typed)).toHaveLength(1);
      expect(sortDebtors([debtor] as never, { search: typed, part: null, byAmount: false })).toHaveLength(1);
      expect(findDebts([debt] as never, typed)).toHaveLength(1);
    }
    expect(sortDebtors([debtor] as never, { search: "Gʻaniyeva", part: null, byAmount: false })).toHaveLength(1);
    expect(findDebts([debt] as never, "ord-0007")).toHaveLength(1);
    expect(findDebts([debt] as never, "ord-0008")).toHaveLength(0);
  });
});
