import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getCompanyOrders, getMyOrders, type Order } from "../api";
import { isOffice } from "../lib/tabs";

/** Сколько последних заказов магазина офис получает за раз. */
const LAST = 20;

/**
 * Последние заказы магазина, новые сверху: агент видит свои, офис — все.
 *
 * Агенту лишний запрос не нужен: его заказы уже лежат в телефоне со вкладки
 * «Заказы», и без связи список здесь тот же.
 */
export function useShopOrders(shopId: number, role: string | undefined): { orders: Order[] | undefined; more: number; failed: boolean; off: boolean } {
  const agent = role === "agent", office = role === "supervisor" || isOffice(role);
  const own = useQuery({ queryKey: ["myOrders"], queryFn: getMyOrders, retry: false, staleTime: 2 * 60_000, enabled: agent });
  const all = useQuery({ queryKey: ["shopOrders", shopId], queryFn: () => getCompanyOrders({ shopId, pageSize: LAST }), retry: false, staleTime: 60_000, enabled: office && shopId > 0 });
  const mine = useMemo(() => own.data?.filter(o => o.shopId === shopId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [own.data, shopId]);
  const orders: Order[] | undefined = agent ? mine : all.data?.data.map(o => ({ ...o, shopName: o.shopName ?? undefined }));
  return {
    orders,
    /** Сколько ещё есть на сервере сверх полученных. */
    more: agent || !all.data ? 0 : Math.max(0, all.data.total - all.data.data.length),
    failed: orders === undefined && (agent ? own.isError : all.isError),
    off: !agent && !office,
  };
}
