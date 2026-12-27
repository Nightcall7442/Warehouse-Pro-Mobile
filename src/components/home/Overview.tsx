/** Сводка фирмы на главной: подсказки, продажи по дням, открытые и последние заказы. Одна на директора и супервайзера. */
import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { getDashboardActivity, getDashboardStatusBreakdown, getDashboardTrends, type SmartAlert, type StatusBreakdown } from "../../api";
import { useContentWidth } from "../../hooks/useContentWidth";
import { useToday } from "../../hooks/useToday";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { useLang, useT } from "../../i18n";
import { KpiColors, KpiColorsDark, Radii, Spacing, Typography, soft } from "../../theme";
import { monthName } from "../../lib/dates";
import { orderStatusLabel } from "../../lib/order-status";
import { orderSlice } from "../../lib/order-tone";
import { plural } from "../../lib/plural";
import { daysOfRange, type SalesRange } from "../../lib/sales-days";
import { dayDate } from "../../lib/team-plans";
import { FadeInItem, ShimmerSkeleton } from "../Animated";
import { DonutChart } from "../Charts";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, IconTile, Row, RowsSkeleton, SectionHead } from "../kit/Group";
import { Segmented } from "../kit/Segmented";
import { OrderRows } from "./OrderRows";
import { SalesCard } from "./SalesCard";

const ALERT = {
  danger: { icon: "alert-circle", tone: "red" },
  warning: { icon: "alert-triangle", tone: "amber" },
  info: { icon: "info", tone: "blue" },
} as const;

/** Подсказки дня: карточки листаются вбок и встают по краю, следующая выглядывает. */
export function Alerts({ items }: { items: readonly SmartAlert[] }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const width = useContentWidth();
  const card = items.length === 1 ? width - Spacing.lg * 2 : Math.min(320, width - 64);
  return (
    <ScrollView
      horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={card + 10}
      style={{ marginHorizontal: -Spacing.lg, marginVertical: -4, flexGrow: 0 }} contentContainerStyle={{ gap: 10, paddingHorizontal: Spacing.lg, paddingVertical: 4 }}
    >
      {items.map((a, i) => {
        const look = ALERT[a.severity] ?? ALERT.info;
        return (
          <View key={i} style={{ width: card, flexDirection: "row", gap: Spacing.md, padding: 14, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: colors.bg.card, ...soft(isDark).raised }}>
            <IconTile icon={look.icon} tone={look.tone} size={38} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, lineHeight: 21, color: colors.text.primary }}>{a.title}</Text>
              <Text numberOfLines={2} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{a.message}</Text>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

/** Блок не загрузился. Рядом с другими блоками — строкой: четыре больших «нет связи» подряд хоронили всё остальное. */
export function Failed({ title, whole }: { title: string; /** На экране больше ничего нет. */ whole?: boolean }) {
  const t = useT();
  if (whole) return <EmptyNote icon="wifi-off" tone="amber" title={title} text={t("Это сбой связи. Потяните вниз, чтобы обновить.", "Bu aloqa uzilishi. Yangilash uchun pastga torting.")} />;
  return <Group><Row lead={<IconTile icon="wifi-off" tone="amber" />} title={title} titleLines={2} subtitle={t("Потяните вниз, чтобы обновить", "Yangilash uchun pastga torting")} /></Group>;
}

export function Sales() {
  const t = useT();
  const lang = useLang();
  const today = dayDate(useToday());
  const [range, setRange] = useState<SalesRange>("7d");
  const { data, isError } = useQuery({
    // Период едет вместе с ответом: пока новый грузится, на графике прежний — целиком, а не вперемешку.
    queryKey: ["dashboardTrends", range], queryFn: async () => ({ range, points: await getDashboardTrends(range) }),
    retry: false, placeholderData: previous => previous,
  });
  if (!data) return isError ? <Failed title={t("Не удалось загрузить продажи", "Sotuvlar yuklanmadi")} /> : <ShimmerSkeleton height={300} radius={Radii.xl} />;
  const period = data.range === "7d" ? t("за 7 дней", "7 kunda") : data.range === "30d" ? t("за 30 дней", "30 kunda") : t(`за ${monthName(today, lang)}`, `${monthName(today, lang)} oyida`);
  return (
    <FadeInItem>
      <SalesCard days={daysOfRange(data.points, data.range, today)} period={period}>
        <Segmented label={t("Период", "Davr")} value={range} onChange={setRange}
          items={[{ key: "7d", label: t("7 дней", "7 kun") }, { key: "30d", label: t("30 дней", "30 kun") }, { key: "month", label: t("Месяц", "Oy") }]} />
      </SalesCard>
    </FadeInItem>
  );
}

export function Statuses() {
  const t = useT();
  const { data, isError } = useQuery({ queryKey: ["dashboardStatus"], queryFn: getDashboardStatusBreakdown, retry: false });
  if (!data) return isError ? <Failed title={t("Не удалось загрузить статусы заказов", "Buyurtma holatlari yuklanmadi")} /> : <ShimmerSkeleton height={190} radius={Radii.xl} />;
  return <FadeInItem><StatusCard rows={data.filter(s => Number(s.count) > 0)} /></FadeInItem>;
}

function StatusCard({ rows }: { rows: readonly StatusBreakdown[] }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const tones = isDark ? KpiColorsDark : KpiColors;
  const total = rows.reduce((acc, s) => acc + Number(s.count), 0);
  const parts = rows.map(s => {
    const tone = orderSlice(s.status);
    return { value: Number(s.count), color: tone === "brand" ? colors.accent.primary : tones[tone], label: orderStatusLabel(s.status) };
  });
  return (
    <View style={{ padding: 18, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: colors.bg.card, ...soft(isDark).raised }}>
      <Text accessibilityRole="header" style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: colors.text.primary }}>{t("Статусы заказов", "Buyurtma holatlari")}</Text>
      {total === 0 ? (
        // Раньше здесь стояло «1 заказ»: ноль подменяли единицей, чтобы не делить на него.
        <EmptyNote compact icon="check-circle" tone="green" title={t("Открытых заказов нет", "Ochiq buyurtma yo'q")} />
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 20, marginTop: Spacing.lg }}>
          <DonutChart segments={parts} size={116} strokeWidth={16} centerLabel={String(total)} centerSublabel={t(plural(total, "заказ", "заказа", "заказов"), "buyurtma")} />
          <View style={{ flex: 1, gap: 9 }}>
            {parts.map(p => (
              <View key={p.label} style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
                <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: p.color }} />
                <Text numberOfLines={1} style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 19, color: colors.text.secondary }}>{p.label}</Text>
                <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.base, lineHeight: 19, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{p.value}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

export function LastOrders({ onAll }: { /** Дверь ко всем заказам — тому, у кого такой экран есть. */ onAll?: () => void }) {
  const t = useT();
  const { data, isError } = useQuery({ queryKey: ["dashboardActivity"], queryFn: getDashboardActivity, retry: false });
  return (
    <View>
      <SectionHead title={t("Последние заказы", "So'nggi buyurtmalar")} action={onAll ? t("Все", "Hammasi") : undefined} onAction={onAll} />
      {data?.length ? <OrderRows showAgent orders={data.slice(0, 10)} />
        : data ? <Group><EmptyNote compact icon="clipboard" title={t("Заказов пока нет", "Hali buyurtma yo'q")} /></Group>
        : isError ? <Failed title={t("Не удалось загрузить заказы", "Buyurtmalar yuklanmadi")} />
        : <RowsSkeleton count={4} lead={0} />}
    </View>
  );
}
