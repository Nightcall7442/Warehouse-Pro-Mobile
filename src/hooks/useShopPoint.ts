import { useCallback, useRef, useState } from "react";
import { haptic } from "../lib/haptics";
import { pointNow, type NoPoint } from "../lib/point-now";

/**
 * Хуже ста метров место магазина не берём: по нему проверяют визиты, и честный
 * выглядел бы отметкой не у магазина — у каждого агента и навсегда.
 */
export const SHOP_POINT_GOOD_M = 100;

/** accuracy — нет у точки, снятой раньше: анкету открыли из очереди. */
export interface ShopPoint { gpsLat: string; gpsLng: string; accuracy?: number }
export type ShopPointTrouble = { why: NoPoint | "mocked" } | { why: "rough"; accuracy: number };

/** Место магазина: снимают, стоя у него. */
export function useShopPoint(start: ShopPoint | null = null) {
  const [state, setState] = useState<{ looking: boolean; point: ShopPoint | null; trouble: ShopPointTrouble | null }>({ looking: false, point: start, trouble: null });
  const busy = useRef(false);

  const take = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setState(s => ({ ...s, looking: true, trouble: null }));
    // Только свежее место: три минуты назад человек был у другого магазина.
    const p = await pointNow({ ask: true, waitMs: 20_000, recent: false }).catch(() => "lost" as const);
    busy.current = false;
    const trouble: ShopPointTrouble | null =
      typeof p === "string" ? { why: p } : p.mocked ? { why: "mocked" } : p.accuracy > SHOP_POINT_GOOD_M ? { why: "rough", accuracy: p.accuracy } : null;
    haptic(trouble ? "error" : "success");
    setState(s => ({
      looking: false, trouble,
      // Прежняя точка остаётся: вторая попытка хуже первой её не портит.
      point: trouble || typeof p === "string" ? s.point : { gpsLat: p.lat.toFixed(8), gpsLng: p.lng.toFixed(8), accuracy: p.accuracy },
    }));
  }, []);

  const clear = useCallback(() => setState({ looking: false, point: null, trouble: null }), []);
  return { ...state, take, clear };
}
