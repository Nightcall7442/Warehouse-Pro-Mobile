import { useQuery } from "@tanstack/react-query";
import { getProducts, type Product } from "../api";
import { useOfflineCopy } from "./useOfflineCopy";

/**
 * Весь каталог с ценами карточки: вкладка «Каталог», карточка товара, сканер.
 *
 * Сервер отдаёт его целиком, поэтому ищут и читают штрих-коды прямо в телефоне —
 * сразу и без связи. Не пришёл — показывается отложенная копия, а savedAt
 * говорит, от какого она времени.
 */
export function useCatalog(enabled = true) {
  const query = useQuery({ queryKey: ["products"], queryFn: () => getProducts(), enabled });
  const { data: products, savedAt } = useOfflineCopy<Product[]>("products", query.data, "shop0");
  return { query, products, savedAt };
}
