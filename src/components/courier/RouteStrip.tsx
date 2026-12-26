/** Ход дня у курьера: сколько довезено, сколько в пути и ещё не взято. */
import React from "react";
import { useQuery } from "@tanstack/react-query";
import { getCourierKpi } from "../../api";
import { useToday } from "../../hooks/useToday";
import { useT } from "../../i18n";
import { localDay } from "../../lib/dates";
import { courierDay, type Route } from "../../lib/route";
import { useThemeColors } from "../../store/theme";
import { SegmentStrip } from "../kit/SegmentStrip";

export function RouteStrip({ route, loading }: { route: Route; loading: boolean }) {
  const t = useT();
  const colors = useThemeColors();
  const today = useToday();
  const { data } = useQuery({ queryKey: ["courierKpi", "today", today], queryFn: () => getCourierKpi("today"), retry: false });
  const { delivered, total, left } = courierDay(route, data?.delivered ?? 0, at => localDay(at) === today);
  const take = route.toTake.length, way = route.onWay.length;
  return (
    <SegmentStrip
      loading={loading} done={delivered} total={total}
      runs={[[colors.status.success, delivered], [colors.brand.primary, way], [colors.border.strong, Math.max(0, left.length - way)]]}
      // Счёт сервера не пришёл — «довезено 0» было бы неправдой.
      title={data ? t(`Довезено ${delivered} из ${total}`, `Yetkazildi: ${delivered} / ${total}`) : t(`Осталось ${left.length}`, `${left.length} ta qoldi`)}
      note={t(`Ожидают ${take} · В пути ${way}`, `Kutmoqda ${take} · Yo'lda ${way}`)}
    />
  );
}
