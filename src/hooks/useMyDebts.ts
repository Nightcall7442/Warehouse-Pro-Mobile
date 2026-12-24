import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMyDebts } from "../api";
import { shopsInDebt } from "../lib/my-debts";
import { useMyQueuedPayments } from "../store/debt-queue";
import { useOfflineCopy } from "./useOfflineCopy";
import { useToday } from "./useToday";

/**
 * Долги моих заказов по магазинам, уже без денег, которые взяты, но с телефона
 * не ушли.
 *
 * Без связи — то, что загрузили в прошлый раз: деньги берут в магазине, а в
 * подсобке её как раз и нет.
 */
export function useMyDebts(enabled = true) {
  const today = useToday();
  const taken = useMyQueuedPayments();
  const query = useQuery({ queryKey: ["myDebts"], queryFn: getMyDebts, retry: false, enabled });
  const live = useMemo(() => (query.data ? { debts: query.data } : undefined), [query.data]);
  const { data, savedAt } = useOfflineCopy("debts", enabled ? live : undefined);
  const shops = useMemo(() => (enabled && data ? shopsInDebt(data.debts, taken, today) : undefined), [enabled, data, taken, today]);
  /** Не свежее: когда загружено то, что на экране. */
  const staleAt = savedAt ? Date.parse(savedAt) : query.isError && query.data ? query.dataUpdatedAt : null;
  return { query, shops, staleAt };
}
