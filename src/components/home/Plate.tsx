/**
 * Главная цифра дня и два окна под ней.
 *
 * Светлая тема — одна плашка цвета бренда с двумя окнами, тёмная — три
 * карточки: на угольном холсте заливка во весь экран тяжелит, а карточки того
 * же тона держат порядок.
 */
import React from "react";
import { Text, View, type ViewStyle } from "react-native";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Typography, soft } from "../../theme";
import { PressableScale } from "../Animated";
import { usePlateText } from "./plate-text";

export function Plate({ children, wells }: { children: React.ReactNode; wells?: React.ReactNode }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  return (
    <View style={isDark ? { gap: 10 } : { gap: 12, padding: 12, borderRadius: Radii.xxl, borderCurve: "continuous", backgroundColor: colors.hero.bg, ...soft(false).raisedLg }}>
      <View style={isDark ? {
        // Плашка главной цифры: в тёмной — карточка, в светлой — заливка бренда.
        backgroundColor: colors.hero.bg,
        borderRadius: Radii.xl, borderCurve: "continuous", paddingHorizontal: 18, paddingVertical: 16, ...soft(true).raised,
      } : { paddingHorizontal: 8, paddingTop: 6, paddingBottom: wells ? 2 : 6 }}>
        {children}
      </View>
      {wells ? <View style={{ flexDirection: "row", gap: 10 }}>{wells}</View> : null}
    </View>
  );
}

/** Доля дорожкой: сколько пройдено из всего. */
export function PlateBar({ share, height = 4 }: { share: number; height?: number }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: isDark ? colors.border.default : "rgba(255,255,255,0.22)" }}>
      <View style={{ height, borderRadius: height / 2, width: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%`, backgroundColor: isDark ? colors.accent.primary : colors.hero.ink }} />
    </View>
  );
}

export function PlateWell({ label, value, of, share, onPress }: { label: string; value: string; of?: string; share?: number; /** Некуда идти — окно просто показывает. */ onPress?: () => void }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const { small, big } = usePlateText();
  const box: ViewStyle = {
    flex: 1, borderRadius: isDark ? Radii.xl : Radii.lg, borderCurve: "continuous", paddingHorizontal: 14, paddingVertical: 12,
    ...(isDark ? { backgroundColor: colors.hero.bg, ...soft(true).raised } : { backgroundColor: "rgba(255,255,255,0.13)" }),
  };
  const body = (
    <>
      <Text numberOfLines={1} style={small}>{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={big}>
        {value}{of ? <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, letterSpacing: 0, color: colors.hero.inkSoft }}>{of}</Text> : null}
      </Text>
      {share !== undefined ? <View style={{ marginTop: 6 }}><PlateBar share={share} /></View> : null}
    </>
  );
  return onPress ? <PressableScale onPress={onPress} style={box}>{body}</PressableScale> : <View style={box}>{body}</View>;
}
