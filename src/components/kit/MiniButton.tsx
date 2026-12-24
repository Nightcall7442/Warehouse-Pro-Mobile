/** Небольшая кнопка внутри карточки: «Повторить», «Готово», «Маршрут». */
import React from "react";
import { ActivityIndicator, Text, type StyleProp, type ViewStyle } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { useWell } from "./tone";

/** solid — главное действие карточки, оно одно; brand — рядом с ним; quiet — всё остальное. */
export type MiniTone = "solid" | "brand" | "quiet" | "danger";

export function MiniButton({ label, icon, tone = "brand", onPress, busy, disabled, grow, height = 40, testID, accessibilityLabel, style }: {
  label?: string; icon?: keyof typeof Feather.glyphMap; tone?: MiniTone; onPress: () => void;
  busy?: boolean; disabled?: boolean;
  /** Делит ширину с соседями поровну. */
  grow?: boolean;
  height?: number; testID?: string; accessibilityLabel?: string; style?: StyleProp<ViewStyle>;
}) {
  const colors = useThemeColors();
  const well = useWell();
  const [bg, ink] =
    tone === "solid" ? [colors.brand.cta, colors.brand.ctaInk]
    : tone === "brand" ? [colors.brand.primaryDim, colors.accent.primary]
    : tone === "danger" ? [colors.status.dangerDim, colors.status.dangerInk]
    : [well, colors.text.primary];
  return (
    <PressableScale
      testID={testID} onPress={onPress} disabled={disabled || busy} haptic={tone === "solid" ? "medium" : "light"} accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
      style={[{
        flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, minHeight: height, minWidth: height, flexGrow: grow ? 1 : 0, flexShrink: 1, flexBasis: grow ? 0 : "auto",
        paddingHorizontal: !label ? 0 : grow ? Spacing.sm : Spacing.base, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: bg,
      }, style]}
    >
      {busy ? <ActivityIndicator size="small" color={ink} /> : icon ? <Feather name={icon} size={label ? 16 : 18} color={ink} /> : null}
      {label ? <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2} style={{ flexShrink: 1, fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: ink }}>{label}</Text> : null}
    </PressableScale>
  );
}
