import { useMemo } from "react";
import { isHere } from "../lib/queue-owner";
import { sendAll } from "../lib/send-all";
import { useAuthStore } from "../store/auth";
import { useOfflineStore } from "../store/offline";

/** Своё неотправленное. Чужая запись на общем телефоне не показывается: кнопка рядом с ней ничего бы не сделала. */
export function useMyQueue() {
  const userId = useAuthStore(s => s.user?.id);
  const allOrders = useOfflineStore(s => s.orders);
  const allActions = useOfflineStore(s => s.deliveryActions);
  const orders = useMemo(() => allOrders.filter(o => isHere(o, userId)), [allOrders, userId]);
  const actions = useMemo(() => allActions.filter(a => isHere(a, userId)), [allActions, userId]);
  return { orders, actions };
}

/** Отправить сейчас, не дожидаясь пауз между попытками. */
export const sendMyQueue = (): Promise<void> => sendAll({ now: true });
