/** Главные действия карточки — плитками в ряд, до них дотягивается большой палец. Главное одно, залито цветом. */
import React from "react";
import { ActivityIndicator, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { PressableScale } from "../Animated";
import { FitText } from "./FitText";

export interface ActionTile {
  key: string;
  icon: keyof typeof Feather.glyphMap;
  label: string;
  onPress: () => void;
  main?: boolean;
  /** Необратимое: красным, чтобы не нажали заодно. */
  danger?: boolean;
  /** Ответа ещё ждут. */
  busy?: boolean;
  /** Слово на плитке короткое — чтение с экрана скажет целиком. */
  said?: string;
  testID?: string;
}

export function ActionTiles({ items }: { items: readonly ActionTile[] }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  if (items.length === 0) return null;
  // Одна — обычная кнопка во всю ширину: плитка на весь экран со значком посередине пустая.
  const alone = items.length === 1;
  return (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {items.map(i => {
        const ink = i.main ? colors.brand.ctaInk : i.danger ? colors.status.dangerInk : colors.text.primary;
        return (
          <PressableScale key={i.key} testID={i.testID} onPress={i.onPress} disabled={i.busy} haptic={i.main ? "medium" : "light"} accessibilityLabel={i.said ?? i.label}
            style={{ flex: 1, flexDirection: alone ? "row" : "column", minHeight: alone ? 52 : 76, alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 2, paddingVertical: Spacing.md, borderRadius: alone ? Radii.lg : Radii.xl, borderCurve: "continuous", backgroundColor: i.main ? colors.brand.cta : colors.bg.card, ...soft(isDark).raisedSm }}>
            {i.busy ? <ActivityIndicator size="small" color={ink} style={{ height: 21 }} /> : <Feather name={i.icon} size={alone ? 18 : 21} color={ink} />}
            <FitText side="center" maxFontSizeMultiplier={1.2} box={alone ? { flexShrink: 1 } : undefined} style={{ fontFamily: Typography.fontSemibold, fontSize: alone ? Typography.size.md : 12.5, lineHeight: alone ? 21 : 17, color: ink }}>{i.label}</FitText>
          </PressableScale>
        );
      })}
    </View>
  );
}
