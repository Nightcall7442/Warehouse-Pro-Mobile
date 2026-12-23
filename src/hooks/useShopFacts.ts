import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMyShops, type Plan } from "../api";
import { spotFrom, type Spot } from "../lib/way";

export interface ShopFacts { phone: string | null; photo: string | null; at: Spot | null }

/**
 * Телефон магазина, его точка на карте и фото — для визита.
 *
 * Сервер отдаёт их вместе с планом. Старый сервер — нет: тогда они берутся из
 * списка магазинов, того же, что во вкладке «Магазины». Лишнего запроса у
 * нового сервера не будет.
 */
export function useShopFacts(plans: readonly Plan[] | undefined): (plan: Plan) => ShopFacts {
  const missing = !!plans?.some(p => p.shopId && p.shopPhone === undefined);
  const { data: shops } = useQuery({ queryKey: ["shops"], queryFn: getMyShops, staleTime: 5 * 60 * 1000, retry: false, enabled: missing });
  const byId = useMemo(() => new Map((shops ?? []).map(s => [s.id, s])), [shops]);
  return useCallback((plan: Plan) => {
    const shop = plan.shopId ? byId.get(plan.shopId) : undefined;
    return {
      phone: (plan.shopPhone ?? shop?.phone) || null,
      photo: (plan.shopPhotoUrl ?? shop?.photoUrl) || null,
      at: spotFrom(plan.shopGpsLat ?? shop?.gpsLat, plan.shopGpsLng ?? shop?.gpsLng),
    };
  }, [byId]);
}
