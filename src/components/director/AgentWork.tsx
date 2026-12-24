/** Работа агента за срок и его сегодняшние визиты. */
import React, { useState } from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getAgentDetail, getPlanForecast, getPlans, type AgentKpiData, type ForecastLine, type KpiPeriod, type Plan } from "../../api";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { clock } from "../../lib/dates";
import { FORECAST_TONE, forecastWord, planShare } from "../../lib/forecast";
import { money, moneyPair } from "../../lib/monthly-plan";
import { noOrderReasonLabel } from "../../lib/no-order-reason";
import { plural } from "../../lib/plural";
import { dots } from "../../lib/text";
import { hasScore } from "../../lib/score";
import { formatMoney } from "../../store/branding";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { ShimmerSkeleton } from "../Animated";
import { Failed } from "../home/Overview";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, IconTile, Row, RowsSkeleton, SectionHead, StatePill } from "../kit/Group";
import { Money } from "../kit/Money";
import { useWell } from "../kit/tone";
import { Figures } from "./Figures";

export function AgentWork({ id, period }: { id: number; period: KpiPeriod }) {
  const t = useT();
  const { data: k, isError } = useQuery({ queryKey: ["agentDetail", id, period], queryFn: () => getAgentDetail(id, period), retry: false });
  // Прогноз плана сервер считает только на месяц.
  const { data: forecast } = useQuery({ queryKey: ["planForecast"], queryFn: getPlanForecast, retry: false, staleTime: 5 * 60_000, enabled: period === "month" });
  if (!k) return isError ? <Failed title={t("Не удалось загрузить показатели", "Ko'rsatkichlar yuklanmadi")} /> : <View style={{ gap: Spacing.md }}><ShimmerSkeleton height={132} radius={20} /><ShimmerSkeleton height={74} radius={20} /></View>;
  const line = period === "month" ? forecast?.agents.find(a => a.userId === id) : undefined;
  return (
    <View style={{ gap: Spacing.md }}>
      <Revenue k={k} line={line?.plan ? line : undefined} />
      <Figures testID="person-figures" items={[
        { key: "visits", label: t("Визиты", "Tashriflar"), value: k.totalPlans > 0 ? String(k.visitedPlans) : "—", of: k.totalPlans > 0 ? t(` из ${k.totalPlans}`, ` / ${k.totalPlans}`) : undefined },
        { key: "returns", label: t("Возвраты", "Qaytarish"), value: String(k.returnCount) },
        hasScore(k) ? { key: "kpi", label: "KPI", value: String(Math.round(k.kpiScore)), of: " · " + k.kpiGrade } : { key: "kpi", label: "KPI", value: "—" },
      ]} />
      {k.assignedShops > 0 ? (
        <Group>
          <Row lead={<IconTile icon="alert-circle" tone={k.totalDebt > 0 ? "red" : "green"} />} kicker={t(`Долг закреплённых магазинов · ${k.assignedShops}`, `Biriktirilgan do'konlar qarzi · ${k.assignedShops}`)}
            title={k.totalDebt > 0 ? formatMoney(k.totalDebt) : t("Долгов нет", "Qarz yo'q")} />
        </Group>
      ) : null}
    </View>
  );
}

function Revenue({ k, line }: { k: AgentKpiData; line: ForecastLine | undefined }) {
  const t = useT();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const well = useWell();
  const share = line ? Math.max(0, Math.min(1, planShare(line) ?? 0)) : 0;
  const small = { fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary } as const;
  return (
    <View style={{ padding: 18, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: colors.bg.card, ...soft(isDark).raised }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 24 }}>
        <Text numberOfLines={1} style={[small, { flex: 1 }]}>{t("Выручка", "Tushum")}</Text>
        {line ? <StatePill label={forecastWord(line.tone, t)} tone={FORECAST_TONE[line.tone]} /> : null}
      </View>
      <Money value={k.revenue} size={28} color={colors.text.primary} unitColor={colors.text.tertiary} />
      <Text numberOfLines={1} style={small}>{k.orderCount > 0
        ? dots(t(`${k.orderCount} ${plural(k.orderCount, "заказ", "заказа", "заказов")}`, `${k.orderCount} ta buyurtma`), t("средний", "o'rtacha") + " " + formatMoney(k.avgOrderValue))
        : t("заказов не было", "buyurtma bo'lmadi")}</Text>
      {line ? (
        <View style={{ marginTop: Spacing.md, gap: 7 }}>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: well, overflow: "hidden" }}>
            <View style={{ width: `${share * 100}%`, height: "100%", borderRadius: 4, backgroundColor: line.tone === "red" ? colors.status.danger : line.tone === "yellow" ? colors.status.warning : line.tone === "green" ? colors.status.success : colors.accent.primary }} />
          </View>
          <Text style={[small, { fontVariant: ["tabular-nums"] }]}>{dots(t("план", "reja") + " " + moneyPair(line.fact, line.plan ?? 0)[1], line.tone === "early" ? null : t("прогноз", "prognoz") + " " + money(line.forecast), line.needPerDay ? t(`нужно ${money(line.needPerDay)} в день`, `kuniga ${money(line.needPerDay)} kerak`) : null)}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Столько визитов видно сразу; дальше — по нажатию. */
const FIRST = 6;

export function VisitsOf({ id }: { id: number }) {
  const router = useRouter();
  const t = useT();
  const day = useToday();
  const [all, setAll] = useState(false);
  // Ключ тот же, что у экрана планов с отбором по агенту: откроется уже загруженным.
  const { data, isError } = useQuery({ queryKey: ["supervisorPlans", day, id], queryFn: () => getPlans(id, day), retry: false });
  const done = data?.filter(p => p.status === "visited").length ?? 0;
  const rows = all ? data : data?.slice(0, FIRST);
  return (
    <View>
      <SectionHead title={t("Визиты сегодня", "Bugungi tashriflar")} count={data?.length ? t(`${done} из ${data.length}`, `${done} / ${data.length}`) : undefined}
        action={data && data.length > FIRST && !all ? t("Все", "Hammasi") : undefined} onAction={() => setAll(true)} />
      {!data ? (isError ? <Failed title={t("Не удалось загрузить визиты", "Tashriflar yuklanmadi")} /> : <RowsSkeleton count={4} lead={0} />)
        : data.length === 0 ? <Group><EmptyNote compact icon="calendar" title={t("На сегодня визитов нет", "Bugun tashrif yo'q")} /></Group>
        : <Group>{rows?.map(p => <VisitRow key={p.id} plan={p} onPress={p.shopId ? () => router.push({ pathname: "/shop/[id]", params: { id: String(p.shopId) } }) : undefined} />)}</Group>}
    </View>
  );
}

function VisitRow({ plan: p, onPress }: { plan: Plan; onPress?: () => void }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const at = clock(p.visitedAt);
  return (
    <Row title={p.shopName ?? t("Магазин", "Do'kon")} subtitle={p.shopAddress ?? undefined} onPress={onPress}
      note={p.status === "visited" && p.hasOrder === false && p.noOrderReason ? { text: t("без заказа:", "buyurtmasiz:") + " " + noOrderReasonLabel(p.noOrderReason, lang), color: colors.status.warningInk } : undefined}
      side={p.status === "visited" ? <StatePill label={at || t("Пройден", "O'tildi")} tone="success" /> : p.status === "skipped" ? <StatePill label={t("Отложен", "Kechiktirildi")} tone="warning" /> : <StatePill label={t("Впереди", "Oldinda")} tone="muted" />} />
  );
}
