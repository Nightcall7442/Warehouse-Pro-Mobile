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
import Animated from "react-native-reanimated";
import { useStepMotion } from "../../hooks/useStepMotion";
import { useThemeColors } from "../../store/theme";

export function StepLayer({ top, dir, testID, children }: {
  top: boolean;
  /** Откуда пришли: 1 — вперёд, −1 — назад, 0 — экран только открылся. */
  dir: -1 | 0 | 1;
  testID: string; children: React.ReactNode;
}) {
  const colors = useThemeColors();
  const motion = useStepMotion(top ? dir : 0);
  return (
    <Animated.View testID={testID} style={[{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }, motion]}>
      {/* Нижний шаг не нажимается и вслух не читается. collapsable — чтобы список шага не пересобирался в миг переезда. */}
      <View collapsable={false} pointerEvents={top ? "auto" : "none"} aria-hidden={!top} style={{ flex: 1, backgroundColor: colors.bg.primary }}>{children}</View>
    </Animated.View>
  );
}
