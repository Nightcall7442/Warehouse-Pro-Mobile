/**
 * Каталог, разложенный для показа.
 *
 * Раскладывается один раз, когда пришёл; поиск и категории только отбирают.
 * Окно заказа сортировало весь каталог на каждую букву — на недорогом телефоне
 * с двумя тысячами товаров это полсекунды тишины после каждого нажатия.
 */
import type { Product } from "../api";
import { barcodeKey } from "./barcode";
import { parseStock } from "./cart";
import { liveMarkdown } from "./sell-first";

export interface Good {
  product: Product;
  /** По чему ищут: название, артикул, категория, штрих-код. */
  text: string;
  category: string;
  /** Уценка по сроку, и товар ещё есть. */
  sellFirst: boolean;
}

export const ALL_GOODS = "all";
export const SELL_FIRST = "sell-first";

const plain = (v: string | null | undefined): string => (v ?? "").trim().toLowerCase().replace(/ё/g, "е"); // i18n-ignore: разбор
const chipOf = (category: string): string => `cat:${category}`;

/** Сначала «продать первым», потом то, что есть, в конце — чего нет на складе. Внутри порядок сервера — по алфавиту. */
export function prepareGoods(products: readonly Product[], today?: string): Good[] {
  const first: Good[] = [], here: Good[] = [], gone: Good[] = [];
  for (const product of products) {
    const stock = parseStock(product.available);
    const has = stock === null || stock > 0;
    const sellFirst = has && liveMarkdown(product, today) !== null;
    const text = [product.name, product.code, product.category, product.barcode].map(plain).join("\n");
    const good = { product, sellFirst, category: plain(product.category), text };
    (sellFirst ? first : has ? here : gone).push(good);
  }
  return [...first, ...here, ...gone];
}

/** Слова ищутся порознь: «кола 1,5» находит «Coca-Cola кола ПЭТ 1,5 л». */
export function pickGoods(goods: readonly Good[], search: string, chip: string = ALL_GOODS): Product[] {
  // Код считан с нулём впереди, а в базе он без нуля (или наоборот): ищется то, что совпадает всегда.
  const words = plain(search).split(/\s+/).filter(Boolean).map(barcodeKey);
  const found: Product[] = [];
  for (const g of goods) {
    if (chip === SELL_FIRST ? !g.sellFirst : chip !== ALL_GOODS && chipOf(g.category) !== chip) continue;
    if (words.every(w => g.text.includes(w))) found.push(g.product);
  }
  return found;
}

/** Категории из самих товаров: они есть и без связи, и пустой среди них нет. */
export function goodsCategories(goods: readonly Good[]): { key: string; label: string }[] {
  const names = new Map<string, string>();
  for (const { category, product } of goods) if (category && !names.has(category)) names.set(category, product.category!.trim());
  return [...names].map(([category, label]) => ({ key: chipOf(category), label })).sort((a, b) => a.label.localeCompare(b.label));
}
