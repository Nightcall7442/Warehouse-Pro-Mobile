import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getShop, type Shop } from "../api";
import { useOfflineCopy } from "./useOfflineCopy";

/**
 * Карточка магазина: сразу — то, что уже известно из списка, потом ответ сервера.
 *
 * Без связи карточка не открывалась вовсе: ни телефона, ни адреса, ни кнопки
 * «Новый заказ», — хотя всё это лежало в списке, из которого в неё пришли. А
 * сорвавшееся обновление прятало уже показанное за «Ошибка загрузки».
 *
 * Один запрос на всех: у супервайзера была своя ручка с тем же ответом,
 * закрытая для оператора, — его карточки не открывались никогда.
 */
export function useShopCard(id: number) {
  const qc = useQueryClient();
  const live = useQuery({ queryKey: ["shop", String(id)], queryFn: () => getShop(id), enabled: id > 0 });
  const listed = useMemo(() => qc.getQueryData<Shop[]>(["shops"])?.find(s => s.id === id), [qc, id]);
  const copy = useOfflineCopy<Shop[]>("shops", undefined);
  const shop = live.data !== undefined ? live.data : listed ?? copy.data?.find(s => s.id === id);
  const shownAt = live.data ? live.dataUpdatedAt : listed ? qc.getQueryState(["shops"])?.dataUpdatedAt : copy.savedAt ? Date.parse(copy.savedAt) : undefined;
  return {
    shop,
    /** Ответ сервера целиком — только его можно править: в списке нет ни заметок, ни территории. */
    full: live.data ?? null,
    failed: shop === undefined && live.isError,
    error: live.error,
    /** Обновить не вышло — на какой час показанное. */
    staleAt: live.isError && shop && shownAt ? shownAt : null,
    refetch: live.refetch,
  };
}
