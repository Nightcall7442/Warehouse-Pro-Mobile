/**
 * Три-четыре числа в ряд на одной карточке: подпись сверху, число под ней.
 * Место делится по содержимому, а не поровну: «495,4 млн» рядом с «84%» резалось.
 */
import React from "react";
import { Text, View } from "react-native";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Typography, soft } from "../../theme";

export interface Figure { key: string; label: string; value: string; of?: string; color?: string }

export function Figures({ items, testID }: { items: readonly Figure[]; testID?: string }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  return (
    <View testID={testID} style={{ flexDirection: "row", paddingVertical: 13, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: colors.bg.card, ...soft(isDark).raised }}>
      {items.map((f, i) => (
        <View key={f.key} style={{ flexGrow: 1, flexShrink: 1, flexBasis: "auto", minWidth: 0, paddingHorizontal: 12, borderLeftWidth: i > 0 ? 1 : 0, borderLeftColor: colors.border.subtle }}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ fontFamily: Typography.fontRegular, fontSize: 12.5, lineHeight: 17, color: colors.text.secondary }}>{f.label}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xl, lineHeight: 27, letterSpacing: -0.3, color: f.color ?? colors.text.primary, fontVariant: ["tabular-nums"] }}>
            {f.value}{f.of ? <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.base, letterSpacing: 0, color: colors.text.tertiary }}>{f.of}</Text> : null}
          </Text>
        </View>
      ))}
    </View>
  );
}
