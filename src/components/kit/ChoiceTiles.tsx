/** Один ответ из двух-трёх — крупными плитками: попадают с первого раза и на ходу. */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { afterKeyboard } from "../../lib/keyboard";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { useWell } from "./tone";
import { FitText } from "./FitText";

export interface Choice<K extends string> { key: K; label: string; icon: keyof typeof Feather.glyphMap; /** Под словом: сумма, пояснение. */ note?: string }

export function ChoiceTiles<K extends string>({ items, value, onChange, label, testID }: {
  items: readonly Choice<K>[];
  /** null — ещё не ответили. */
  value: K | null;
  onChange: (key: K) => void;
  /** Вопрос — для чтения вслух. */
  label: string;
  testID: string;
}) {
  const colors = useThemeColors();
  const well = useWell();
  return (
    <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", gap: Spacing.sm }}>
      {items.map(i => {
        const on = i.key === value;
        const ink = on ? colors.accent.primary : colors.text.primary;
        return (
          <PressableScale key={i.key} testID={`${testID}-${i.key}`} onPress={() => { if (!on) afterKeyboard(() => onChange(i.key)); }} haptic={on ? "none" : "selection"} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={i.note ? `${i.label}, ${i.note}` : i.label}
            style={{ flex: 1, minHeight: 84, alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: Spacing.xs, paddingVertical: Spacing.md, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: on ? colors.brand.primaryDim : well }}>
            {/* Галочка встаёт на место значка: выбор виден и без цвета. */}
            <Feather name={on ? "check" : i.icon} size={20} color={on ? ink : colors.text.secondary} />
            <Text numberOfLines={2} maxFontSizeMultiplier={1.2} style={{ textAlign: "center", fontFamily: on ? Typography.fontBold : Typography.fontSemibold, fontSize: 13, lineHeight: 17, color: ink }}>{i.label}</Text>
            {i.note ? <FitText side="center" maxFontSizeMultiplier={1.2} style={{ fontFamily: Typography.fontMedium, fontSize: 12, lineHeight: 16, color: on ? ink : colors.text.secondary, fontVariant: ["tabular-nums"] }}>{i.note}</FitText> : null}
          </PressableScale>
        );
      })}
    </View>
  );
}
