// Warehouse Pro — главная директора, супервайзера и оператора.
import React, { useState } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getDashboardActivity, getDashboardStatusBreakdown, getDashboardTrends, getSmartAlerts, type SmartAlert, type StatusBreakdown } from "../../api";
import { useAuthStore } from "../../store/auth";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { useLang, useT } from "../../i18n";
import { KpiColors, KpiColorsDark, Radii, Spacing, Typography, soft } from "../../theme";
import { monthName } from "../../lib/dates";
import { orderStatusLabel } from "../../lib/order-status";
import { orderSlice } from "../../lib/order-tone";
import { plural } from "../../lib/plural";
import { canSeeAgentMap, canSeeSalesDashboard } from "../../lib/tabs";
import { FadeInItem, ShimmerSkeleton } from "../Animated";
import { DonutChart } from "../Charts";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, IconTile, RowsSkeleton, SectionHead } from "../kit/Group";
import { Segmented } from "../kit/Segmented";
import { HomeScroll } from "./HomeScroll";
import { MoneyRows } from "./MoneyRows";
import { MONEY_KEYS } from "./money-keys";
import { OrderRows } from "./OrderRows";
import { QuickTiles, type QuickTile } from "./QuickTiles";
import { SalesCard } from "./SalesCard";
import { daysOfRange, type SalesRange } from "../../lib/sales-days";

const KEYS = [["dashboardTrends"], ["dashboardStatus"], ["dashboardActivity"], ["smartAlerts"], ["notificationCounts"], ["announcements"], ...MONEY_KEYS];

export function SupervisorHome() {
  const router = useRouter();
  const t = useT();
  const role = useAuthStore(s => s.user?.role);

  /*
    Динамика продаж, статусы заказов и последние заказы — сводка директора и
    супервайзера. Оператору сервер её не отдаёт (dashboard.* — supervisorQuery),
    и его главная показывала три пустые карточки, под которыми каждый раз
    уходили три запроса с отказом 403. Кому сводка положена — решает одно
    правило, canSeeSalesDashboard; остальным ни карточек, ни запросов.
  */
  const salesDashboard = canSeeSalesDashboard(role);
  const { data: alerts } = useQuery({ queryKey: ["smartAlerts"], queryFn: getSmartAlerts, retry: false });

  const tiles: QuickTile[] = [
    { key: "plans", icon: "calendar", tone: "brand", label: t("Планы", "Rejalar"), onPress: () => router.push("/(tabs)/plans") },
    { key: "shops", icon: "shopping-bag", tone: "blue", label: t("Магазины", "Do'konlar"), onPress: () => router.push("/(tabs)/shops") },
    { key: "profile", icon: "user", tone: "pink", label: t("Профиль", "Profil"), onPress: () => router.push("/(tabs)/profile") },
  ];
  /*
    «Слежение» — тем же правилом, что и вкладка карты (canSeeAgentMap):
    agent.getLocations стоит на supervisorQuery, оператору сервер отказывает.
  */
  if (canSeeAgentMap(role)) tiles.unshift({ key: "tracking", icon: "map-pin", tone: "green", label: t("Слежение", "Kuzatuv"), onPress: () => router.push("/(tabs)/tracking") });

  return (
    <HomeScroll title={t("Главная", "Bosh sahifa")} keys={KEYS}>
      {alerts?.length ? <Alerts items={alerts.slice(0, 4)} /> : null}
      <QuickTiles items={tiles} />
      {/*
        Долги выше графиков намеренно: динамика отвечает «как идут дела», а
        долги — «что делать сегодня». Строка ведёт на список, где первыми стоят
        самые старые.
      */}
      <MoneyRows role={role} />
      {salesDashboard ? <><Sales /><Statuses /><LastOrders /></> : null}
    </HomeScroll>
  );
}

const ALERT = {
  danger: { icon: "alert-circle", tone: "red" },
  warning: { icon: "alert-triangle", tone: "amber" },
  info: { icon: "info", tone: "blue" },
} as const;

/** Подсказки дня: карточки листаются вбок и встают по краю, следующая выглядывает. */
function Alerts({ items }: { items: readonly SmartAlert[] }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const { width } = useWindowDimensions();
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

function Failed({ title }: { title: string }) {
  const t = useT();
  return <Group><EmptyNote compact icon="wifi-off" tone="amber" title={title} text={t("Это сбой связи. Потяните вниз, чтобы обновить.", "Bu aloqa uzilishi. Yangilash uchun pastga torting.")} /></Group>;
}

function Sales() {
  const t = useT();
  const lang = useLang();
  const [range, setRange] = useState<SalesRange>("7d");
  const { data, isError } = useQuery({
    // Период едет вместе с ответом: пока новый грузится, на графике прежний — целиком, а не вперемешку.
    queryKey: ["dashboardTrends", range], queryFn: async () => ({ range, points: await getDashboardTrends(range) }),
    retry: false, placeholderData: previous => previous,
  });
  if (!data) return isError ? <Failed title={t("Не удалось загрузить продажи", "Sotuvlar yuklanmadi")} /> : <ShimmerSkeleton height={300} radius={Radii.xl} />;
  const period = data.range === "7d" ? t("за 7 дней", "7 kunda") : data.range === "30d" ? t("за 30 дней", "30 kunda") : t(`за ${monthName(new Date(), lang)}`, `${monthName(new Date(), lang)} oyida`);
  return (
    <FadeInItem>
      <SalesCard days={daysOfRange(data.points, data.range)} period={period}>
        <Segmented label={t("Период", "Davr")} value={range} onChange={setRange}
          items={[{ key: "7d", label: t("7 дней", "7 kun") }, { key: "30d", label: t("30 дней", "30 kun") }, { key: "month", label: t("Месяц", "Oy") }]} />
      </SalesCard>
    </FadeInItem>
  );
}

function Statuses() {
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

function LastOrders() {
  const t = useT();
  const { data, isError } = useQuery({ queryKey: ["dashboardActivity"], queryFn: getDashboardActivity, retry: false });
  return (
    <View>
      <SectionHead title={t("Последние заказы", "So'nggi buyurtmalar")} />
      {data?.length ? <OrderRows showAgent orders={data.slice(0, 10)} />
        : data ? <Group><EmptyNote compact icon="clipboard" title={t("Заказов пока нет", "Hali buyurtma yo'q")} /></Group>
        : isError ? <Failed title={t("Не удалось загрузить заказы", "Buyurtmalar yuklanmadi")} />
        : <RowsSkeleton count={4} lead={0} />}
    </View>
  );
}
