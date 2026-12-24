import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { listMyDeliveries, type Delivery } from "../api";
import { routeOf, withAccepted, type Route } from "../lib/route";
import { useAuthStore } from "../store/auth";
import { useOfflineStore } from "../store/offline";
import { useOfflineCopy } from "./useOfflineCopy";

export interface CourierRoute extends Route {
  /** Все заказы рейса; undefined — показать ещё нечего. */
  orders: Delivery[] | undefined;
  loading: boolean;
  failed: boolean;
  /** Когда загружено то, что показано. */
  loadedAt: number;
  /** Обновить не вышло, показано загруженное тогда-то. */
  staleAt: number | null;
}

/**
 * Рейс курьера — один на «Мой день», «Доставки» и сдачу заказа.
 *
 * Лежит на телефоне вместе с составом заказов: приложение выгрузилось в подвале
 * магазина — и маршрута не стало, а сдать заказ с возвратом было негде.
 */
export function useRoute(): CourierRoute {
  const userId = useAuthStore(s => s.user?.id);
  const marks = useOfflineStore(s => s.deliveryActions);
  const { data: fresh, isLoading, isError, dataUpdatedAt } = useQuery({
    queryKey: ["myDeliveries"],
    queryFn: async () => { const r = await listMyDeliveries(); return Array.isArray(r) ? r : []; },
    retry: false,
  });
  const live = useMemo(() => fresh && withAccepted(fresh, dataUpdatedAt, marks, userId), [fresh, dataUpdatedAt, marks, userId]);
  // Пустой рейс тоже откладывается (поэтому обёртка): иначе утром без связи
  // вставали бы вчерашние, уже довезённые заказы.
  const { data: kept, fromCopy, savedAt } = useOfflineCopy<{ orders: Delivery[] }>("route", useMemo(() => live && { orders: live }, [live]));
  const copyAt = fromCopy && savedAt ? Date.parse(savedAt) : null;
  const orders = useMemo(() => kept && (copyAt === null ? kept.orders : withAccepted(kept.orders, copyAt, marks, userId)), [kept, copyAt, marks, userId]);
  const route = useMemo(() => routeOf(orders ?? [], marks, userId), [orders, marks, userId]);
  const loadedAt = copyAt ?? dataUpdatedAt;

  return { ...route, orders, loadedAt, loading: isLoading && !orders, failed: isError && !orders, staleAt: isError && orders ? loadedAt : null };
}
