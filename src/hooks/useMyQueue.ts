import { useMemo } from "react";
import { useAuthStore } from "../store/auth";
import { isOwnedBy, useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";

/** Своё неотправленное. Чужая запись на общем телефоне не показывается: кнопка рядом с ней ничего бы не сделала. */
export function useMyQueue() {
  const userId = useAuthStore(s => s.user?.id);
  const allOrders = useOfflineStore(s => s.orders);
  const allActions = useOfflineStore(s => s.deliveryActions);
  const orders = useMemo(() => allOrders.filter(o => !o.synced && isOwnedBy(o, userId)), [allOrders, userId]);
  const actions = useMemo(() => allActions.filter(a => !a.synced && isOwnedBy(a, userId)), [allActions, userId]);
  return { orders, actions };
}

/** Сначала новые магазины: заказ на точку, заведённую без связи, иначе не сдвинется. */
export async function sendMyQueue(): Promise<void> {
  await useShopQueue.getState().sync();
  await useOfflineStore.getState().syncAll();
}
