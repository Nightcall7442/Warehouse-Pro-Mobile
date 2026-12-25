/**
 * Верхняя полоса экрана.
 *
 * Стоит на месте, а список уходит под неё: заголовок в начале крупный, при
 * прокрутке уменьшается, и только тогда под полосой появляется линия — как в
 * системных приложениях. Раньше у каждого экрана была своя шапка, она уезжала
 * вместе со страницей, и посреди списка было не понять, где ты.
 */
import React from "react";
import { Text, View } from "react-native";
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { useT } from "../../i18n";
import { afterKeyboard } from "../../lib/keyboard";
import { PressableScale } from "../Animated";
import { TOP_BAR_HEIGHT } from "./sizes";
import { FitText } from "./FitText";

export function TopBar({ title, subtitle, y, revealAt, onBack, right, children }: {
  title: string;
  /** Мелкая строка под заголовком — у экрана, открытого поверх другого. */
  subtitle?: string | null;
  y?: SharedValue<number>;
  /** Имя стоит крупно на самой странице: в полосе оно проступает, когда то уехало на столько. */
  revealAt?: number;
  /** Есть — экран открыт поверх другого: стрелка и заголовок обычного размера. */
  onBack?: () => void;
  right?: React.ReactNode;
  /** Стоит под заголовком и не прокручивается: поиск, отбор. */
  children?: React.ReactNode;
}) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const t = useT();
  const still = useSharedValue(0);
  const at = y ?? still;

  const heading = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(at.get(), [0, 48], [1, 0.75], Extrapolation.CLAMP) }],
  }));
  const line = useAnimatedStyle(() => ({ opacity: interpolate(at.get(), [2, 20], [0, 1], Extrapolation.CLAMP) }));
  const words = useAnimatedStyle(() => ({ opacity: revealAt === undefined ? 1 : interpolate(at.get(), [revealAt - 8, revealAt + 16], [0, 1], Extrapolation.CLAMP) }));

  return (
    <View style={{ paddingTop: insets.top, backgroundColor: colors.bg.primary, zIndex: 2 }}>
      <View style={{ height: TOP_BAR_HEIGHT, flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingLeft: onBack ? Spacing.sm : Spacing.lg, paddingRight: Spacing.lg }}>
        {onBack ? (
          <PressableScale onPress={() => afterKeyboard(onBack)} haptic="none" hitSlop={{ top: 4, bottom: 4, left: 8, right: 4 }} accessibilityLabel={t("Назад", "Orqaga")}
            style={{ width: 44, height: 44, borderRadius: Radii.full, alignItems: "center", justifyContent: "center" }}>
            <Feather name="arrow-left" size={22} color={colors.text.primary} />
          </PressableScale>
        ) : null}
        <Animated.View aria-hidden={revealAt !== undefined} style={[{ flex: 1, minWidth: 0 }, words]}>
          {onBack ? (
            <FitText least={0.8} accessibilityRole={revealAt === undefined ? "header" : undefined} maxFontSizeMultiplier={1.3}
              style={{ fontFamily: Typography.fontBold, fontSize: subtitle ? Typography.size.lg : Typography.size.xl, lineHeight: subtitle ? 22 : undefined, color: colors.text.primary }}>{title}</FitText>
          ) : (
            <Animated.View style={[{ transformOrigin: "0% 50%" }, heading]}>
              <FitText least={0.7} accessibilityRole="header" maxFontSizeMultiplier={1.3}
                style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size["2xl"], lineHeight: 36, letterSpacing: -0.4, color: colors.text.primary }}>{title}</FitText>
            </Animated.View>
          )}
          {onBack && subtitle ? <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 17, color: colors.text.secondary }}>{subtitle}</Text> : null}
        </Animated.View>
        {right ? <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>{right}</View> : null}
      </View>
      {children}
      <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0, bottom: 0, height: 1, backgroundColor: colors.border.default }, line]} />
    </View>
  );
}

/** Круглая кнопка-значок для полосы. */
export function BarButton({ icon, onPress, label, badge, active, testID }: {
  icon: keyof typeof Feather.glyphMap; onPress: () => void; label: string;
  /** Число в уголке; 0 — уголка нет. */
  badge?: number; active?: boolean; testID?: string;
}) {
  const colors = useThemeColors();
  return (
    <PressableScale onPress={onPress} testID={testID} accessibilityLabel={badge ? `${label}: ${badge}` : label} accessibilityState={active === undefined ? undefined : { selected: active }}
      hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
      style={{ width: 40, height: 40, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", backgroundColor: active ? colors.brand.primaryDim : colors.bg.elevated }}>
      <Feather name={icon} size={19} color={active ? colors.accent.primary : colors.text.primary} />
      {badge ? (
        <View style={{ position: "absolute", top: -2, right: -2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: colors.status.danger }}>
          {/* Больше девяти — «9+»: точное число на таком значке не читается, а «много» читается. */}
          <Text maxFontSizeMultiplier={1} style={{ fontFamily: Typography.fontBold, fontSize: 10.5, lineHeight: 14, color: colors.bg.primary }}>{badge > 9 ? "9+" : badge}</Text>
        </View>
      ) : null}
    </PressableScale>
  );
}
