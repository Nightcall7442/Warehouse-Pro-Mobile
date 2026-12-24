/** Показатели месяца: оценка, из чего она сложилась, и зарплата — дверью на её разбор. */
import React from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getAgentKpi, getMySalary, type AgentKpiData } from "../../api";
import { useT } from "../../i18n";
import { hasScore } from "../../lib/score";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { ShimmerSkeleton } from "../Animated";
import { Group, IconTile, Row, SectionHead } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { useTone, useWell, type Tone } from "../kit/tone";

/** Выручка, за которую сервер ставит полный балл (kpi.ts: maxRevenue). */
const FULL_REVENUE = 10_000_000;
const cap = (n: number): number => Math.max(0, Math.min(100, Number(n) || 0));

function parts(kpi: AgentKpiData, t: ReturnType<typeof useT>): { key: string; label: string; tone: Tone; value: number }[] {
  const visits = { key: "visits", label: t("Визиты", "Tashriflar"), tone: "teal", value: cap(kpi.visitCompletionRate) } as const;
  // Мерчандайзера сервер судит по визитам: выручки и долгов у него не бывает, и четыре пустые полосы — не его провал.
  return kpi.visitsOnly ? [visits] : [
    visits,
    { key: "revenue", label: t("Выручка", "Tushum"), tone: "blue", value: cap((kpi.revenue / FULL_REVENUE) * 100) },
    { key: "conversion", label: t("Конверсия", "Konversiya"), tone: "amber", value: kpi.totalPlans > 0 ? cap((kpi.orderCount / kpi.totalPlans) * 100) : 0 },
    { key: "returns", label: t("Без возвратов", "Qaytarishsiz"), tone: "green", value: cap(100 - kpi.returnRate) },
    { key: "debts", label: t("Долги", "Qarz"), tone: "coral", value: cap(kpi.debtCollectionRate) },
  ];
}

export function ScoreCard() {
  const t = useT();
  const router = useRouter();
  const colors = useThemeColors();
  const { data: kpi, isLoading, isError, refetch, isFetching } = useQuery({ queryKey: ["agentKpi", "month"], queryFn: () => getAgentKpi("month"), retry: false });
  /*
    Зарплата — своим запросом: показатели её не считают и не содержат.

    Под этим ключом лежит ответ целиком, как и на экране «Зарплата». Раньше
    «План» клал туда одно число, и «Зарплата», открытая следом, падала: она
    ждала разбор, а находила сумму.
  */
  const { data: salary } = useQuery({ queryKey: ["mySalary", "month"], queryFn: () => getMySalary("month"), select: r => r.totalSalary, retry: false });

  return (
    <View>
      <SectionHead title={t("Показатели", "Ko'rsatkichlar")} count={t("за месяц", "oy uchun")} />
      {isLoading ? <ShimmerSkeleton height={212} radius={Radii.xl} /> : (
        <Group>
          {kpi ? <Score kpi={kpi} /> : isError ? (
            <Row lead={<IconTile icon="wifi-off" tone="amber" size={36} />} titleLines={2} title={t("Показатели не загрузились", "Ko'rsatkichlar yuklanmadi")}
              action={<MiniButton icon="refresh-cw" accessibilityLabel={t("Повторить", "Qayta urinish")} busy={isFetching} onPress={() => { void refetch(); }} />} />
          ) : null}
          {salary !== undefined ? <Row key="salary" lead={<IconTile icon="credit-card" tone="pink" size={36} />} title={t("Зарплата", "Oylik")} side={<Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{formatMoney(salary)}</Text>} chevron onPress={() => router.push("/salary")} /> : null}
        </Group>
      )}
    </View>
  );
}

function Score({ kpi }: { kpi: AgentKpiData }) {
  const t = useT();
  const colors = useThemeColors();
  // Месяц только начался: «F, 0 из 100» — приговор до первого визита.
  if (!hasScore(kpi)) return <Row lead={<IconTile icon="bar-chart-2" size={36} />} title={t("Пока нет данных", "Hozircha ma'lumot yo'q")} note={{ text: t("Балл появится после первого визита или заказа в этом месяце.", "Ball shu oydagi birinchi tashrif yoki buyurtmadan keyin chiqadi."), color: colors.text.secondary, lines: 3 }} />;
  const [bg, ink] =
    kpi.kpiGrade === "A" ? [colors.status.successDim, colors.status.successInk]
    : kpi.kpiGrade === "B" ? [colors.status.infoDim, colors.status.infoInk]
    : kpi.kpiGrade === "C" ? [colors.status.warningDim, colors.status.warningInk]
    : [colors.status.dangerDim, colors.status.dangerInk];
  return (
    <View style={{ padding: Spacing.lg, gap: Spacing.base }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
        <View style={{ width: 48, height: 48, borderRadius: 15, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: bg }}>
          <Text maxFontSizeMultiplier={1.1} style={{ fontFamily: Typography.fontExtraBold, fontSize: 24, color: ink }}>{kpi.kpiGrade}</Text>
        </View>
        <Text style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xxl, letterSpacing: -0.4, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{Math.round(kpi.kpiScore)}</Text>
        <Text style={{ flex: 1, fontFamily: Typography.fontRegular, fontSize: Typography.size.base, color: colors.text.secondary, marginLeft: -6, marginTop: 5 }}>{t("из 100", "100 dan")}</Text>
      </View>
      <View style={{ gap: 10 }}>{parts(kpi, t).map(p => <Bar key={p.key} label={p.label} tone={p.tone} value={p.value} />)}</View>
    </View>
  );
}

function Bar({ label, tone, value }: { label: string; tone: Tone; value: number }) {
  const colors = useThemeColors();
  const color = useTone(tone);
  const well = useWell();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
      <Text numberOfLines={1} style={{ width: "36%", fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.secondary }}>{label}</Text>
      <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: well, overflow: "hidden" }}>
        <View style={{ width: `${value}%`, height: "100%", borderRadius: 3, backgroundColor: color }} />
      </View>
      <Text maxFontSizeMultiplier={1.2} style={{ width: 42, textAlign: "right", fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{Math.round(value)}%</Text>
    </View>
  );
}
