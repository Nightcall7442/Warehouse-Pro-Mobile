/** Работа курьера за срок: сколько доставлено, сколько нет и сколько принято оплат. */
import React from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { getCourierDetail, type KpiPeriod } from "../../api";
import { useT } from "../../i18n";
import { plural } from "../../lib/plural";
import { dots } from "../../lib/text";
import { formatMoney } from "../../store/branding";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { ShimmerSkeleton } from "../Animated";
import { Failed } from "../home/Overview";
import { Money } from "../kit/Money";
import { Figures } from "./Figures";

export function CourierWork({ id, period }: { id: number; period: KpiPeriod }) {
  const t = useT();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const { data, isError } = useQuery({ queryKey: ["courierDetail", id, period], queryFn: () => getCourierDetail(id, period), retry: false });
  const s = data?.stats;
  if (!s) return isError ? <Failed title={t("Не удалось загрузить показатели", "Ko'rsatkichlar yuklanmadi")} /> : <View style={{ gap: Spacing.md }}><ShimmerSkeleton height={112} radius={20} /><ShimmerSkeleton height={74} radius={20} /></View>;
  const small = { fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary } as const;
  return (
    <View style={{ gap: Spacing.md }}>
      <View style={{ padding: 18, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: colors.bg.card, ...soft(isDark).raised }}>
        <Text style={small}>{t("Доставлено на сумму", "Yetkazilgan summa")}</Text>
        <Money value={s.deliveredAmount} size={28} color={colors.text.primary} unitColor={colors.text.tertiary} />
        <Text numberOfLines={1} style={small}>{dots(
          t(`${s.delivered} ${plural(s.delivered, "заказ", "заказа", "заказов")}`, `${s.delivered} ta buyurtma`),
          s.workDays > 0 ? t(`${s.workDays} ${plural(s.workDays, "рабочий день", "рабочих дня", "рабочих дней")}`, `${s.workDays} ish kuni`) : null,
        )}</Text>
      </View>
      <Figures testID="person-figures" items={[
        { key: "failed", label: t("Сорвано", "Yetkazilmadi"), value: String(s.failed), color: s.failed > 0 ? colors.status.dangerInk : undefined },
        { key: "returned", label: t("С возвратом", "Qaytarishli"), value: String(s.returned) },
        { key: "rate", label: t("Успешных", "Natija"), value: s.delivered + s.failed > 0 ? `${Math.round(s.successRate)}%` : "—" },
      ]} />
      <Text style={{ paddingHorizontal: Spacing.xs, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{t("Принято оплат:", "Qabul qilingan to'lovlar:")} {formatMoney(s.cashCollected)}</Text>
    </View>
  );
}
