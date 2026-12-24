/** Ход дня под заголовком: по отрезку на дело, и словами — сколько сделано и что осталось. */
import React from "react";
import { Text, View } from "react-native";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { ShimmerSkeleton } from "../Animated";

/** Больше — отрезки тоньше пальца и сливаются: тогда одна полоса долями. */
const MAX_SEGMENTS = 20;
const HEIGHT = 44;

export function SegmentStrip({ loading, runs, title, note, done, total }: {
  loading?: boolean;
  /** Цвет и сколько отрезков. */
  runs: readonly (readonly [color: string, count: number])[];
  /** Слева, заметно. */
  title: string;
  /** Справа, тише. */
  note?: string;
  done: number; total: number;
}) {
  const colors = useThemeColors();
  if (loading) {
    return (
      <View style={{ height: HEIGHT, paddingHorizontal: Spacing.lg, gap: 10 }}>
        <ShimmerSkeleton width={140} height={14} radius={7} />
        <ShimmerSkeleton height={6} radius={3} />
      </View>
    );
  }
  if (total === 0) return null;
  const parts = total > MAX_SEGMENTS ? runs.filter(([, n]) => n > 0) : runs.flatMap(([color, n]) => Array.from({ length: n }, () => [color, 1] as const));
  return (
    <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: done }} accessibilityLabel={title} style={{ height: HEIGHT, paddingHorizontal: Spacing.lg }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: Spacing.md }}>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ flexShrink: 0, fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{title}</Text>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ flex: 1, textAlign: "right", fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 20, color: colors.text.secondary, fontVariant: ["tabular-nums"] }}>{note}</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 3, marginTop: 8 }}>
        {parts.map(([color, n], i) => <View key={i} style={{ flexGrow: n, flexBasis: 0, height: 6, borderRadius: 3, backgroundColor: color }} />)}
      </View>
    </View>
  );
}
