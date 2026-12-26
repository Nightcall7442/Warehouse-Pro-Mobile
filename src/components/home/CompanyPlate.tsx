/**
 * День всей фирмы: сколько наторговали, сколько заказов, сколько довезли.
 *
 * С вчерашним днём сравнивает полоска, а не «−62 %»: в десять утра любой день
 * хуже вчерашнего, и красная стрелка каждое утро только пугала бы. Процент
 * появляется, когда вчерашнее уже перекрыто.
 */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useQuery } from "@tanstack/react-query";
import { getDashboardKpis } from "../../api";
import { useToday } from "../../hooks/useToday";
import { useT } from "../../i18n";
import { formatMoney } from "../../store/branding";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Typography } from "../../theme";
import { ShimmerSkeleton } from "../Animated";
import { Money } from "../kit/Money";
import { Plate, PlateBar, PlateWell } from "./Plate";
import { usePlateText } from "./plate-text";

export function CompanyPlate({ onOrders, onDelivered }: { onOrders?: () => void; onDelivered?: () => void }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const { small, big } = usePlateText();
  const today = useToday();
  // Число — в ключе: без связи наутро здесь прочерк, а не вчерашняя выручка под словом «сегодня».
  const { data: day, isError } = useQuery({ queryKey: ["dashboardKpis", today], queryFn: getDashboardKpis, retry: false });

  const route = day ? day.deliveredToday + day.deliveryPending : 0;
  const before = day?.yesterdayRevenue ?? 0;
  const share = day && before > 0 ? day.todayRevenue / before : 0;
  const above = share > 1 ? Math.round((share - 1) * 100) : 0;

  return (
    <Plate wells={<>
      <PlateWell label={t("Заказов", "Buyurtmalar")} value={day ? String(day.todayOrders) : "—"} onPress={onOrders} />
      <PlateWell label={t("Доставлено", "Yetkazildi")} value={day ? String(day.deliveredToday) : "—"} of={route > 0 ? t(` из ${route}`, ` / ${route}`) : undefined}
        share={day && route > 0 ? day.deliveredToday / route : undefined} onPress={onDelivered} />
    </>}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 22 }}>
        <Text numberOfLines={1} style={[small, { flexShrink: 1 }]}>{t("Выручка сегодня", "Bugungi tushum")}</Text>
        {above > 0 ? (
          <View testID="company-above" style={{ flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radii.full, backgroundColor: isDark ? colors.status.successDim : "rgba(255,255,255,0.18)" }}>
            <Feather name="arrow-up" size={12} color={isDark ? colors.status.successInk : colors.hero.ink} />
            <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: Typography.fontBold, fontSize: 12, lineHeight: 15, color: isDark ? colors.status.successInk : colors.hero.ink, fontVariant: ["tabular-nums"] }}>{above}%</Text>
          </View>
        ) : null}
      </View>
      {day ? (
        <>
          <Money value={day.todayRevenue} size={33} color={colors.hero.ink} unitColor={colors.hero.inkSoft} />
          {before > 0 ? <View style={{ marginTop: 8, marginBottom: 7 }}><PlateBar share={share} /></View> : null}
          <Text numberOfLines={1} style={small}>{before > 0 ? t("вчера", "kecha") + " " + formatMoney(before) : t("вчера продаж не было", "kecha sotuv bo'lmadi")}</Text>
        </>
      ) : isError ? (
        // Прочерк, а не ноль: «0 сум» без связи читается как день без продаж.
        <>
          <Text style={[big, { fontSize: 32, lineHeight: 40 }]}>—</Text>
          <Text style={small}>{t("Нет связи — потяните вниз, чтобы обновить", "Aloqa yo'q — yangilash uchun pastga torting")}</Text>
        </>
      ) : (
        <>
          <ShimmerSkeleton width={190} height={30} radius={8} style={{ marginTop: 6, marginBottom: 12 }} />
          <ShimmerSkeleton width={130} height={13} radius={6} />
        </>
      )}
    </Plate>
  );
}
