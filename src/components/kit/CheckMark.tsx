/** Кружок выбора: пусто, часть, всё. Нажимает его строка, сам он только показывает. */
import React from "react";
import { View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { PressableScale } from "../Animated";

export function CheckMark({ on, some, off, box = 36 }: { on: boolean; /** Выбрана часть группы. */ some?: boolean; /** Выбрать нельзя. */ off?: boolean; /** Место под кружок: чтобы строки не прыгали, когда он встаёт вместо значка. */ box?: number }) {
  const colors = useThemeColors();
  const lit = on || some;
  return (
    <View collapsable={false} style={{ width: box, height: box, alignItems: "center", justifyContent: "center", opacity: off ? 0.35 : 1 }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", borderColor: lit ? colors.brand.primary : colors.border.strong, borderWidth: 2, backgroundColor: lit ? colors.brand.primary : undefined }}>
        {lit ? <Feather name={on ? "check" : "minus"} size={14} color={colors.brand.ink} /> : null}
      </View>
    </View>
  );
}

/**
 * Он же отдельной кнопкой слева от строки: отметить всю группу, не раскрывая
 * её. Нажимается весь столбец по высоте строки, а не один кружок.
 */
export function CheckColumn({ on, some, off, box = 36, label, onPress, testID }: { on: boolean; some?: boolean; off?: boolean; box?: number; label: string; onPress: () => void; testID?: string }) {
  return (
    <PressableScale onPress={onPress} disabled={off} haptic="selection" testID={testID} accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: on ? true : some ? "mixed" : false }}
      style={{ paddingLeft: Spacing.lg, paddingRight: Spacing.md, justifyContent: "center" }}>
      <CheckMark on={on} some={some} box={box} />
    </PressableScale>
  );
}
