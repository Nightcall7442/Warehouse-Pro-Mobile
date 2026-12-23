import type { TextStyle } from "react-native";
import { useThemeColors } from "../../store/theme";
import { Typography } from "../../theme";

/** Подпись и число на плашке. */
export function usePlateText(): { small: TextStyle; big: TextStyle } {
  const colors = useThemeColors();
  return {
    small: { fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.hero.inkSoft },
    big: { fontFamily: Typography.fontExtraBold, fontSize: 26, lineHeight: 32, letterSpacing: -0.4, color: colors.hero.ink, fontVariant: ["tabular-nums"] },
  };
}
