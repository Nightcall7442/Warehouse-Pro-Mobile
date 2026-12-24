import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getOrderById } from "../api";
import type { Handover } from "../lib/handover";
import { useRoute } from "./useRoute";

const CLOSED = new Set(["delivered", "cancelled", "returned"]);

/**
 * Заказ, который сдают: из рейса на телефоне сразу, с сервера — следом.
 *
 * Экран ждал карточку заказа с сервера, и у двери без связи сдать заказ было
 * негде: ни частичной оплаты, ни возврата по позициям.
 */
export function useHandover(id: string | undefined): {
  order: Handover | undefined; failed: boolean; refetch: () => void;
  /** Показано загруженное раньше: обновить не вышло. */
  staleAt: number | null;
} {
  const { orders, loadedAt } = useRoute();
  const { data, isError, refetch } = useQuery({ queryKey: ["order", id], queryFn: () => getOrderById(Number(id)), enabled: !!id });
  const stop = orders?.find(o => o.id === Number(id));
  const order = useMemo((): Handover | undefined => {
    if (data) return { ...data, shopName: data.shop?.name ?? stop?.shopName ?? null, graceDays: stop?.graceDays, closed: CLOSED.has(data.status) };
    // Рейс от сервера прежней версии — без состава: по нему заказ не сдать.
    return stop?.items && stop.subtotal !== undefined ? { ...stop, subtotal: stop.subtotal, items: stop.items } : undefined;
  }, [data, stop]);
  return { order, failed: isError && !order, refetch: () => { void refetch(); }, staleAt: isError && !data && order ? loadedAt : null };
}
