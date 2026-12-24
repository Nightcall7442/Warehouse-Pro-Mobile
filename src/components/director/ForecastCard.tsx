/**
 * План месяца: сколько продано, где сегодня надо быть и чем месяц кончится.
 *
 * Под чертой — только те, кто не дотягивает: по остальным делать нечего.
 */
import React from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getPlanForecast, type PlanForecast } from "../../api";
import { useLang, useT } from "../../i18n";
import { monthName } from "../../lib/dates";
import { FORECAST_TONE, forecastWord, lagging, noPlans, planShare } from "../../lib/forecast";
import { money, moneyPair } from "../../lib/monthly-plan";
import { dots } from "../../lib/text";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { FadeInItem, ShimmerSkeleton } from "../Animated";
import { Group, Row, SectionHead, StatePill } from "../kit/Group";
import { ShopAvatar } from "../kit/ShopAvatar";
import { useWell } from "../kit/tone";
import { Failed } from "../home/Overview";

export function ForecastCard({ onTeam }: { onTeam: () => void }) {
  const t = useT();
  const { data, isError } = useQuery({ queryKey: ["planForecast"], queryFn: getPlanForecast, retry: false, staleTime: 5 * 60_000 });
  if (!data) return isError ? <Failed title={t("Не удалось загрузить план месяца", "Oylik reja yuklanmadi")} /> : <ShimmerSkeleton height={150} radius={20} />;
  // Планов в фирме не ставят — карточка про пустоту только занимала бы место.
  if (noPlans(data)) return null;
  return <FadeInItem><Forecast data={data} onTeam={onTeam} /></FadeInItem>;
}

function Forecast({ data, onTeam }: { data: PlanForecast; onTeam: () => void }) {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const weak = lagging(data);
  return (
    <View testID="plan-forecast">
      <SectionHead title={t("План месяца", "Oylik reja")} action={t("Команда", "Jamoa")} onAction={onTeam} />
      <Group>
        {data.company.plan ? <Company data={data} /> : null}
        {weak.map(a => (
          <Row key={a.userId} lead={<ShopAvatar id={a.userId} name={a.name} size={38} />} title={a.name}
            subtitle={a.needPerDay ? t(`нужно ${money(a.needPerDay)} в день`, `kuniga ${money(a.needPerDay)} kerak`) : undefined}
            // Процент — куда выйдет к концу месяца, а не сколько уже продано.
            value={`${a.forecastPct ?? 0}%`} valueColor={a.tone === "red" ? colors.status.dangerInk : colors.status.warningInk}
            accessibilityLabel={dots(a.name, forecastWord(a.tone, t), t(`прогноз ${a.forecastPct ?? 0}%`, `prognoz ${a.forecastPct ?? 0}%`))}
            onPress={() => router.push({ pathname: "/team/[id]", params: { id: String(a.userId) } })} />
        ))}
      </Group>
    </View>
  );
}

function Company({ data: { company, days, month } }: { data: PlanForecast }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const well = useWell();
  const done = Math.max(0, Math.min(1, planShare(company) ?? 0));
  const today = days.total > 0 ? days.passed / days.total : 0;
  const [fact, plan] = moneyPair(company.fact, company.plan ?? 0);
  const at = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1);
  const bar = company.tone === "red" ? colors.status.danger : company.tone === "yellow" ? colors.status.warning : company.tone === "green" ? colors.status.success : colors.accent.primary;
  return (
    <View style={{ paddingHorizontal: Spacing.lg, paddingVertical: Spacing.base, gap: Spacing.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flex: 1, fontFamily: Typography.fontExtraBold, fontSize: 22, lineHeight: 28, letterSpacing: -0.3, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>
          {fact}<Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.md, letterSpacing: 0, color: colors.text.secondary }}>{t(" из ", " / ") + plan}</Text>
        </Text>
        <StatePill label={forecastWord(company.tone, t)} tone={FORECAST_TONE[company.tone]} />
      </View>
      <View
        accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(done * 100) }}
        accessibilityLabel={t(`Продано ${Math.round(done * 100)}% плана, по календарю ${Math.round(today * 100)}%`, `Rejaning ${Math.round(done * 100)}% sotildi, kalendar bo'yicha ${Math.round(today * 100)}%`)}
        style={{ height: 14, justifyContent: "center" }}
      >
        <View style={{ height: 8, borderRadius: 4, backgroundColor: well, overflow: "hidden" }}>
          <View style={{ width: `${done * 100}%`, height: "100%", borderRadius: 4, backgroundColor: bar }} />
        </View>
        {done < 1 ? <View style={{ position: "absolute", left: `${Math.min(99, today * 100)}%`, width: 3, height: 14, marginLeft: -1, borderRadius: 2, backgroundColor: colors.text.primary }} /> : null}
      </View>
      <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, fontVariant: ["tabular-nums"] }}>
        {dots(
          t(`${monthName(at, lang)}, рабочих дней осталось ${days.left}`, `${monthName(at, lang)}, ${days.left} ish kuni qoldi`),
          company.tone === "early" ? null : t("прогноз", "prognoz") + " " + money(company.forecast) + (company.forecastPct ? ` (${company.forecastPct}%)` : ""),
        )}
      </Text>
    </View>
  );
}
