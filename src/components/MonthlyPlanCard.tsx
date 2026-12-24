/**
 * Норма месяца, какой её поставил супервайзер.
 *
 * Одного процента мало: 60 % — спокойно 25-го числа и тревожно 5-го. Поэтому
 * на полосе засечкой стоит, где сегодня быть по календарю, а под ней — сколько
 * осталось и сколько это в день.
 *
 * «Нормы нет» и «норма не доехала» — разные вещи: на любую беду карточка
 * отвечала «не назначена», и агент шёл выяснять к супервайзеру то, что
 * чинится повтором.
 */
import React from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { getMyQuota, type MyQuota } from "../api";
import { useT } from "../i18n";
import { computePace, money, moneyPair, quotaOverall, quotaParts, type QuotaPart, type QuotaPartKey } from "../lib/monthly-plan";
import { plural } from "../lib/plural";
import { dots } from "../lib/text";
import { useThemeColors } from "../store/theme";
import { Radii, Spacing, Typography } from "../theme";
import { ShimmerSkeleton } from "./Animated";
import { Group, IconTile, Row, StatePill } from "./kit/Group";
import { MiniButton } from "./kit/MiniButton";
import { useWell, type StateTone } from "./kit/tone";

export function MonthlyPlanCard({ quiet = false }: { /** Нормы нет — ничего не рисовать: у мерчандайзера её обычно и не ставят. */ quiet?: boolean }) {
  const t = useT();
  const { data: quota, isLoading, isError, isFetching, refetch } = useQuery({ queryKey: ["myQuota"], queryFn: () => getMyQuota(), retry: false, staleTime: 5 * 60 * 1000 });

  if (isLoading) return <ShimmerSkeleton height={136} radius={Radii.xl} />;
  // Обновить не вышло, а прежние числа есть — остаются они.
  if (isError && quota === undefined) {
    return (
      <Group>
        <Row lead={<IconTile icon="wifi-off" tone="amber" size={36} />} titleLines={2} title={t("Не удалось загрузить норму месяца", "Oylik normani yuklab bo'lmadi")}
          action={<MiniButton icon="refresh-cw" accessibilityLabel={t("Повторить", "Qayta urinish")} busy={isFetching} onPress={() => { void refetch(); }} />} />
      </Group>
    );
  }
  const overall = quota ? quotaOverall(quota) : null;
  if (!quota || overall === null) {
    if (quiet) return null;
    return <Group><Row lead={<IconTile icon="target" size={36} />} titleLines={2} title={t("Норма на этот месяц не назначена", "Bu oyga norma qo'yilmagan")} subtitle={t("Её ставит супервайзер", "Uni supervisor qo'yadi")} /></Group>;
  }
  return <Group><Norm quota={quota} overall={overall} /></Group>;
}

function Norm({ quota, overall }: { quota: MyQuota; overall: number }) {
  const t = useT();
  const colors = useThemeColors();
  const well = useWell();
  const parts = quotaParts(quota);
  const pace = computePace(quota);
  // Ход месяца меряется деньгами; нормы по выручке нет — судить не по чему.
  const paid = parts.some(p => p.key === "revenue");
  const state: { label: string; tone: StateTone; color: string } | null = !paid ? null : {
    done: { label: t("Выполнен", "Bajarildi"), tone: "success" as const, color: colors.status.success },
    ahead: { label: t("С опережением", "Oldinda"), tone: "success" as const, color: colors.status.success },
    onTrack: { label: t("По графику", "Jadvalda"), tone: "brand" as const, color: colors.accent.primary },
    behind: { label: t("Отстаёте", "Orqada"), tone: "warning" as const, color: colors.status.warning },
  }[pace.status];
  // Рабочие дни называет новый сервер; у прежнего счёт по календарю.
  const left = pace.daysLeft <= 0
    ? quota.workDays ? t("рабочих дней больше нет", "ish kunlari tugadi") : t("сегодня последний день", "bugun oxirgi kun")
    : quota.workDays && t(`${pace.daysLeft} ${plural(pace.daysLeft, "рабочий день", "рабочих дня", "рабочих дней")}`, `${pace.daysLeft} ish kuni`);
  const label: Record<QuotaPartKey, string> = { revenue: t("Выручка", "Tushum"), orders: t("Заказы", "Buyurtmalar"), visits: t("Визиты", "Tashriflar") };
  const show = ({ key, actual, target }: QuotaPart): [string, string] =>
    key === "revenue" ? moneyPair(actual, target) : key === "visits" ? [String(Math.round(actual)), Math.round(target) + "%"] : [String(Math.round(actual)), String(Math.round(target))];

  return (
    <View style={{ paddingHorizontal: Spacing.lg, paddingVertical: Spacing.base, gap: Spacing.md }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flex: 1, fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, color: colors.text.primary }}>{t("План месяца", "Oylik reja")}</Text>
        {state ? <StatePill label={state.label} tone={state.tone} /> : null}
        <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xl, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{overall}%</Text>
      </View>
      <View
        accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: overall }}
        accessibilityLabel={t(`Выполнено ${overall}%, к этому дню нужно ${pace.expectedPct}%`, `${overall}% bajarildi, shu kunga ${pace.expectedPct}% kerak`)}
        style={{ height: 14, justifyContent: "center" }}
      >
        <View style={{ height: 8, borderRadius: 4, backgroundColor: well, overflow: "hidden" }}>
          <View style={{ width: `${overall}%`, height: "100%", borderRadius: 4, backgroundColor: state?.color ?? colors.accent.primary }} />
        </View>
        {overall < 100 ? <View style={{ position: "absolute", left: `${Math.min(99, pace.expectedPct)}%`, width: 3, height: 14, marginLeft: -1, borderRadius: 2, backgroundColor: colors.text.primary }} /> : null}
      </View>
      <View style={{ flexDirection: "row", gap: Spacing.md }}>
        {parts.map(p => { const [done, norm] = show(p); return (
          <View key={p.key} style={{ flex: p.key === "revenue" ? 1.5 : 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontFamily: Typography.fontRegular, fontSize: 12.5, lineHeight: 17, color: colors.text.secondary }}>{label[p.key]}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, lineHeight: 21, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>
              {done}<Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.tertiary }}>{" / " + norm}</Text>
            </Text>
          </View>
        ); })}
      </View>
      {paid ? (
        <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, fontVariant: ["tabular-nums"] }}>
          {pace.status === "done"
            ? t("Норма закрыта — всё сверху идёт в плюс", "Norma yopildi — ustidagisi ortiqcha")
            : dots(t(`Осталось ${money(pace.remaining)}`, `${money(pace.remaining)} qoldi`), pace.daysLeft > 0 && t(`по ${money(pace.perDay)} в день`, `kuniga ${money(pace.perDay)}`), left)}
        </Text>
      ) : null}
    </View>
  );
}
