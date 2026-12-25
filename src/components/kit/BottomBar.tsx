/**
 * Нижняя полоса экрана: главное действие стоит на месте, пока листают.
 *
 * Кнопка в конце длинной анкеты терялась за полями, а при открытой клавиатуре
 * её не было вовсе. Внутри KeyboardSpace полоса поднимается вместе с ней.
 */
import React from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardOpen } from "../../hooks/useKeyboardOpen";
import { useThemeColors } from "../../store/theme";
import { Spacing, safeBottomPadding } from "../../theme";
import { OnBackdrop } from "./tone";

export function BottomBar({ children, above, testID }: {
  /** Кнопки в ряд. */
  children: React.ReactNode;
  /** Над ними: итог или то, что мешает нажать. */
  above?: React.ReactNode;
  testID?: string;
}) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  // Клавиатура закрывает и системную полосу: запас под неё на экране 360×800 съедал целую строку анкеты.
  const floor = useKeyboardOpen() ? Spacing.md : safeBottomPadding(insets.bottom, Spacing.md);
  return (
    <View testID={testID} style={{ gap: Spacing.md, paddingTop: Spacing.md, paddingHorizontal: Spacing.lg, paddingBottom: floor, borderTopWidth: 1, borderTopColor: colors.border.default, backgroundColor: colors.bg.secondary }}>
      <OnBackdrop value>
        {above}
        <View style={{ flexDirection: "row", gap: Spacing.sm }}>{children}</View>
      </OnBackdrop>
    </View>
  );
}
