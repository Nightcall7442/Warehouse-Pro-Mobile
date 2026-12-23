/** Ход дня под заголовком: по отрезку на визит, и словами — сколько пройдено и осталось. */
import React from "react";
import { Text, View } from "react-native";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { useT } from "../../i18n";
import type { DayPlan } from "../../lib/day-plan";
import { dots } from "../../lib/text";
import { ShimmerSkeleton } from "../Animated";

/** Больше — отрезки тоньше пальца и сливаются: тогда одна полоса долями. */
const MAX_SEGMENTS = 20;
const HEIGHT = 44;

export function DayStrip({ day, loading }: { day: DayPlan; loading: boolean }) {
  const t = useT();
  const colors = useThemeColors();
  if (loading) {
    return (
      <View style={{ height: HEIGHT, paddingHorizontal: Spacing.lg, gap: 10 }}>
        <ShimmerSkeleton width={140} height={14} radius={7} />
        <ShimmerSkeleton height={6} radius={3} />
      </View>
    );
  }
  if (day.total === 0) return null;
  const done = day.passed.length, left = day.ahead.length, later = day.postponed.length;
  const runs: [string, number][] = [[colors.status.success, done], [colors.brand.primary, left > 0 ? 1 : 0], [colors.border.strong, Math.max(0, left - 1)], [colors.status.warning, later]];
  const parts = day.total > MAX_SEGMENTS ? runs.filter(([, n]) => n > 0) : runs.flatMap(([color, n]) => Array.from({ length: n }, (): [string, number] => [color, 1]));
  return (
    <View
      accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: day.total, now: done }}
      accessibilityLabel={t(`Пройдено ${done} из ${day.total}`, `${day.total} tadan ${done} tasi bajarildi`)}
      style={{ height: HEIGHT, paddingHorizontal: Spacing.lg }}
    >
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: Spacing.md }}>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ flexShrink: 0, fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>
          {t(`Пройдено ${done} из ${day.total}`, `${day.total} tadan ${done} tasi bajarildi`)}
        </Text>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ flex: 1, textAlign: "right", fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 20, color: colors.text.secondary, fontVariant: ["tabular-nums"] }}>
          {dots(left > 0 && t(`осталось ${left}`, `${left} ta qoldi`), later > 0 && t(`отложено ${later}`, `${later} ta keyinga`))}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: 3, marginTop: 8 }}>
        {parts.map(([color, n], i) => <View key={i} style={{ flexGrow: n, flexBasis: 0, height: 6, borderRadius: 3, backgroundColor: color }} />)}
      </View>
    </View>
  );
}
