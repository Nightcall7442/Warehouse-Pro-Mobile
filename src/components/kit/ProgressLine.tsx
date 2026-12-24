/** Тонкая полоса выполнения под строкой. Больше ста процентов — просто полная. */
import React from "react";
import { View } from "react-native";
import { useThemeColors } from "../../store/theme";
import { useWell } from "./tone";

export function ProgressLine({ part, color, label }: { /** Доля: 0…1. */ part: number; color?: string; label?: string }) {
  const colors = useThemeColors();
  const well = useWell();
  const pct = Math.max(0, Math.min(100, Math.round(part * 100)));
  return (
    <View accessible={!!label} accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: well }}>
      <View style={{ width: `${pct}%`, height: 6, borderRadius: 3, backgroundColor: color ?? (pct >= 100 ? colors.status.success : colors.brand.primary) }} />
    </View>
  );
}
