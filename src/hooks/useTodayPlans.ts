import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getPlans, type Plan } from "../api";
import { useQueuedPlans } from "../lib/plan-queue";
import type { VisitAction } from "../store/visit-queue";
import { useOfflineCopy } from "./useOfflineCopy";
import { useToday } from "./useToday";

interface DayPlans { day: string; plans: Plan[] }

/**
 * Визиты следующих дней — для утреннего напоминания (useVisitReminders), раз в час.
 *
 * Ключ свой: под общим «plans» главная, отметка визита и каждый заказ
 * перечитывали вместе с сегодняшним маршрутом ещё три чужих дня.
 */
export const AHEAD = "plansAhead";

export interface TodayPlans {
  /** undefined — показать ещё нечего: едет или не доехало. Пустой список — визитов нет. */
  plans: Plan[] | undefined;
  /** Отметки, которые ждут связи или отвергнуты, — по номеру плана. */
  queued: Map<number, VisitAction>;
  loading: boolean;
  failed: boolean;
  /** Обновить не вышло, показано загруженное тогда-то. */
  staleAt: number | null;
}

/**
 * Маршрут на сегодня — один на «Мой день», «План» и утреннее напоминание.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * Три запроса под тремя ключами: отметил визит на «Плане» — на главной он ещё
 * «План», а отмеченный без связи не считался там вовсе. И жил маршрут только в
 * памяти: приложение выгрузилось в подвале магазина — и отмечать стало нечего,
 * «Не удалось загрузить план» до первой связи.
 *
 * ── Как теперь ──────────────────────────────────────────────────────────────
 *
 * Очередь отметок наложена сразу здесь, поэтому числа везде одни. Маршрут
 * откладывается на телефон вместе с числом, на которое он составлен: вчерашний
 * за сегодняшний не выдаётся — тогда честное «не загрузилось».
 */
export function useTodayPlans({ enabled = true, live = false }: { enabled?: boolean; /** Экран открыт: спрашивать раз в минуту. */ live?: boolean } = {}): TodayPlans {
  const day = useToday();
  const qc = useQueryClient();
  const { data: fresh, isLoading, isError, dataUpdatedAt } = useQuery({
    queryKey: ["plans", day],
    queryFn: async () => { const r = await getPlans(); return Array.isArray(r) ? r : []; },
    // Полночь прошла без связи — маршрут, спрошенный с вечера, уже здесь. Пустой не
    // в счёт: визиты ставят и ночью, и «На сегодня визитов нет» было бы неправдой.
    initialData: () => { const asked = qc.getQueryData<Plan[]>([AHEAD, day]); return asked?.length ? asked : undefined; },
    initialDataUpdatedAt: () => qc.getQueryState([AHEAD, day])?.dataUpdatedAt,
    retry: false,
    enabled,
    refetchInterval: live ? 60_000 : false,
  });
  const dated = useMemo<DayPlans | undefined>(() => (fresh ? { day, plans: fresh } : undefined), [fresh, day]);
  const { data: kept, fromCopy, savedAt } = useOfflineCopy<DayPlans>("plans", dated);
  const known = kept?.day === day ? kept.plans : undefined;
  const { plans, queued } = useQueuedPlans(known);

  return {
    plans: known ? plans : undefined,
    queued,
    loading: isLoading && !known,
    failed: isError && !known,
    staleAt: isError && known ? (fromCopy && savedAt ? Date.parse(savedAt) : dataUpdatedAt) : null,
  };
}
