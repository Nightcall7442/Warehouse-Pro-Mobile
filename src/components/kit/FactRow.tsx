/** Сведение одной строкой: что — слева, сколько или какой — справа. */
import React from "react";
import { Text } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { PressableRow } from "../Animated";

export function FactRow({ icon, label, value, onPress, selectable, testID }: {
  icon: keyof typeof Feather.glyphMap; label: string; value: string;
  /** Позвонить, открыть карту: значение окрашено, видно, что нажимается. */
  onPress?: () => void;
  /** Код, который переписывают: долгим нажатием копируется. */
  selectable?: boolean;
  testID?: string;
}) {
  const colors = useThemeColors();
  return (
    <PressableRow testID={testID} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={`${label}: ${value}`}
      style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md, minHeight: 50, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}>
      <Feather name={icon} size={17} color={colors.text.tertiary} />
      <Text style={{ flexShrink: 0, maxWidth: "45%", fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary }}>{label}</Text>
      <Text selectable={selectable} style={{ flex: 1, textAlign: "right", fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, lineHeight: 20, color: onPress ? colors.accent.primary : colors.text.primary, fontVariant: ["tabular-nums"] }}>{value}</Text>
    </PressableRow>
  );
}
