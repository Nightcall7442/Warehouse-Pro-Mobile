/** Один ответ из многих коротких — чипами в несколько рядов, чтобы видно было все сразу. */
import React from "react";
import { Text, View } from "react-native";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { useWell } from "./tone";

export function ChipWrap<K extends string>({ items, value, onChange, label, testID }: {
  items: readonly { key: K; label: string }[];
  value: K | null;
  /** Нажали выбранный — ответ снимают. */
  onChange: (key: K | null) => void;
  label: string;
  testID: string;
}) {
  const colors = useThemeColors();
  const well = useWell();
  return (
    <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm }}>
      {items.map(i => {
        const on = i.key === value;
        return (
          <PressableScale key={i.key} testID={`${testID}-${i.key}`} onPress={() => onChange(on ? null : i.key)} haptic="selection" accessibilityRole="radio" accessibilityState={{ checked: on }} hitSlop={{ top: 2, bottom: 2, left: 2, right: 2 }}
            style={{ minHeight: 40, minWidth: 56, alignItems: "center", justifyContent: "center", paddingHorizontal: Spacing.base, borderRadius: Radii.full, backgroundColor: on ? colors.brand.primary : well }}>
            <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: on ? colors.brand.ink : colors.text.primary, fontVariant: ["tabular-nums"] }}>{i.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}
