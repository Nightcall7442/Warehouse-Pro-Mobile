/**
 * Шаг внутри экрана — как страница поверх предыдущей: товары заказа поверх
 * выбора магазина, правка поверх карточки.
 *
 * Пройденные шаги остаются под ним: вернулся со сводки к товарам — список
 * стоит там, где его оставили, а не прыгает к началу, как перезагруженная
 * страница. Едет сам шаг целиком, коротко; при выключенных анимациях — никак.
 */
import React from "react";
import { View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { APPEAR_MS, CSS_EASE_OUT } from "../../lib/motion";
import { useThemeColors } from "../../store/theme";

const FORWARD = { from: { opacity: 0, transform: [{ translateX: 40 }] }, to: { opacity: 1, transform: [{ translateX: 0 }] } };
const BACK = { from: { opacity: 0.4, transform: [{ translateX: -24 }] }, to: { opacity: 1, transform: [{ translateX: 0 }] } };

export function StepLayer({ top, dir, testID, children }: {
  top: boolean;
  /** Откуда пришли: 1 — вперёд, −1 — назад, 0 — экран только открылся. */
  dir: -1 | 0 | 1;
  testID: string; children: React.ReactNode;
}) {
  const colors = useThemeColors();
  const reduced = useReducedMotion();
  const motion = top && dir !== 0 && !reduced
    ? { animationName: dir > 0 ? FORWARD : BACK, animationDuration: APPEAR_MS, animationTimingFunction: CSS_EASE_OUT, animationFillMode: "backwards" as const }
    : null;
  return (
    <Animated.View testID={testID} style={[{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }, motion]}>
      {/* Нижний шаг не нажимается и вслух не читается. */}
      <View pointerEvents={top ? "auto" : "none"} aria-hidden={!top} style={{ flex: 1, backgroundColor: colors.bg.primary }}>{children}</View>
    </Animated.View>
  );
}
