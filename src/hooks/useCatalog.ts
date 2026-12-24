import { useQuery } from "@tanstack/react-query";
import { getProducts, type Product } from "../api";
import { useFirstTry } from "./useFirstTry";
import { useOfflineCopy } from "./useOfflineCopy";

/**
 * Весь каталог: вкладка «Каталог», карточка товара, сканер — с ценами карточки,
 * новый заказ — с ценами и ступенями своего магазина.
 *
 * Сервер отдаёт его целиком, поэтому ищут и читают штрих-коды прямо в телефоне —
 * сразу и без связи. Не пришёл — показывается отложенная копия, а savedAt
 * говорит, от какого она времени.
 */
export function useCatalog(enabled = true, shopId?: number) {
  const query = useQuery({ queryKey: shopId ? ["products", shopId] : ["products"], queryFn: () => getProducts(undefined, shopId), enabled });
  const { data, fromCopy, savedAt, cardPrices } = useOfflineCopy<Product[]>("products", query.data, `shop${shopId ?? 0}`);
  const early = useFirstTry(query, shopId ?? 0);
  return {
    query, fromCopy,
    /** Цен этого магазина на телефоне нет — показаны цены карточки, без ступеней. */
    cardPrices,
    // Чужие цены на секунду не показываем: свои уже едут.
    products: cardPrices && early ? undefined : data,
    savedAt: early ? null : savedAt,
  };
}
