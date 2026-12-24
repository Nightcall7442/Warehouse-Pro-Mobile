import { useState } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { getOrderById, type Order, type OrderDetail } from "../api";
import { ORDER_FIGURES } from "../lib/stale-keys";
import { isRetryableError } from "../store/offline";

type Listed = Order[] | { data?: Order[] } | { pages?: { data?: Order[] }[] } | undefined;

const rowsOf = (list: Listed): Order[] =>
  Array.isArray(list) ? list : list && "pages" in list ? (list.pages ?? []).flatMap(p => p.data ?? []) : (list as { data?: Order[] } | undefined)?.data ?? [];

/** Тот же заказ из списка, с которого его открыли. */
function listed(client: QueryClient, id: number): Order | undefined {
  for (const key of ["myOrders", "shopOrders", "companyOrders"]) {
    for (const [, list] of client.getQueriesData<Listed>({ queryKey: [key] })) {
      const found = rowsOf(list).find(o => o.id === id);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Карточка заказа.
 *
 * Номер, магазин, сумма и состояние известны ещё из списка — экран открывается
 * с ними сразу, а состав доезжает следом. Без связи на экране остаётся то же:
 * раньше вместо них стояло «Заказ не загрузился» во весь экран.
 */
export function useOrderCard(id: number) {
  const client = useQueryClient();
  const [seed] = useState(() => listed(client, id));
  const query = useQuery<OrderDetail | null>({ queryKey: ["order", String(id)], queryFn: () => getOrderById(id), enabled: id > 0, staleTime: 30_000 });
  // Запрос не дошёл — это про связь, а не про заказ: он на месте, и загруженный
  // раньше остаётся на экране. Отказ сервера — заказа у человека больше нет.
  const offline = query.isError && isRetryableError(query.error);
  const gone = query.data === null || (query.isError && !offline);
  const full = gone ? null : query.data ?? null;
  return {
    /** Всё о заказе; null — ещё едет или не доехало. */
    full,
    head: gone ? null : full ?? seed ?? null,
    gone, offline,
    staleAt: offline && full ? query.dataUpdatedAt : null,
    refetch: query.refetch,
    // Заказ стоит и в списках, и в сводках: изменился здесь — перечитать везде.
    refresh: () => { for (const queryKey of [["order", String(id)], ...ORDER_FIGURES]) void client.invalidateQueries({ queryKey }); },
  };
}
