import React, { useCallback, useEffect, useRef, useState } from "react";
import { RefreshControl } from "react-native";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useThemeColors } from "../store/theme";

/**
 * «Потянуть, чтобы обновить» — кружок крутится, только когда тянул человек.
 *
 * Раньше экраны отдавали сюда isRefetching: он истинен при ЛЮБОМ обновлении —
 * вернулся на вкладку, вышел из фона, — и кружок сам собой выезжал сверху,
 * сдвигая список под пальцем. Плюс на Android он был серым на белом кружке:
 * tintColor понимает только iOS, там нужны colors и фон.
 */
export function usePullRefresh(run: () => Promise<unknown> | unknown) {
  const colors = useThemeColors();
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(run);
  const alive = useRef(true);
  useEffect(() => { latest.current = run; });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try { await latest.current(); }
    catch { /* отказ показывает сам экран */ }
    finally { if (alive.current) setRefreshing(false); }
  }, []);

  const control = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={colors.accent.primary}
      colors={[colors.accent.primary]}
      progressBackgroundColor={colors.bg.elevated}
    />
  );
  return { refreshing, onRefresh, control };
}

/**
 * То же, но по списку запросов экрана. Запрос, который этому человеку не
 * положен (enabled: false), не трогается: refetch() у него ушёл бы на сервер
 * и вернулся отказом.
 */
export function usePullQueries(keys: readonly QueryKey[]) {
  const qc = useQueryClient();
  return usePullRefresh(() => Promise.all(keys.map(queryKey => qc.refetchQueries({ queryKey, type: "active" }))));
}
