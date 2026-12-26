import type { Product } from "../../api";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { parseStock } from "../../lib/cart";
import { priceAt } from "../../lib/price-tiers";
import { liveMarkdown, markdownUntil, priceBeforeMarkdown } from "../../lib/sell-first";
import { formatQty, unitShort } from "../../lib/units";
import { formatMoney } from "../../store/branding";
import { usePlaceWords } from "./goods-place";

/** Что сказано о товаре на плитке и в строке — одними словами и из одного места. */
export function useGoodWords(product: Product, value: number) {
  const t = useT();
  const lang = useLang();
  const place = usePlaceWords();
  const today = useToday();
  const stock = parseStock(product.available);
  const has = stock === null || stock > 0;
  const price = priceAt(product.unitPrice, product.tiers, value);
  const mark = has ? liveMarkdown(product, today) : null;
  const was = mark ? priceBeforeMarkdown(product, price, today) : null;
  const unit = unitShort(product.unit, lang);
  return {
    stock, has, price: Number(price), unit,
    left: stock === null ? t("остаток неизвестен", "qoldiq noma'lum") : `${formatQty(stock)} ${unit}`,
    was: was ? formatMoney(was) : null,
    until: mark ? t(`до ${markdownUntil(mark)}`, `${markdownUntil(mark)} gacha`) : null,
    state: !has ? place.noneShort : mark ? t("Продать первым", "Birinchi sotish") : stock === null ? null : t("В наличии", "Bor"),
  };
}
