/** Пусто, не загрузилось, нет связи — одинаково: цветной знак, что случилось, что сделать. */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { IconTile } from "./Group";
import type { Tone } from "./tone";

export function EmptyNote({ icon, tone = "brand", title, text, action, onAction, compact }: {
  icon: keyof typeof Feather.glyphMap; tone?: Tone; title: string; text?: string;
  action?: string; onAction?: () => void;
  /** Внутри карточки: меньше воздуха. */
  compact?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <View style={{ alignItems: "center", paddingVertical: compact ? Spacing.xl : 56, paddingHorizontal: compact ? Spacing.lg : Spacing.xxl }}>
      <IconTile icon={icon} tone={tone} size={compact ? 48 : 64} />
      <Text style={{ fontFamily: Typography.fontSemibold, fontSize: compact ? Typography.size.md : Typography.size.lg, lineHeight: compact ? 21 : 24, color: colors.text.primary, textAlign: "center", marginTop: Spacing.md }}>{title}</Text>
      {text ? <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary, textAlign: "center", marginTop: Spacing.xs }}>{text}</Text> : null}
      {action && onAction ? (
        <PressableScale onPress={onAction} style={{ marginTop: Spacing.lg, minHeight: 44, paddingHorizontal: Spacing.xl, borderRadius: Radii.md, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: colors.brand.primaryDim }}>
          <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, color: colors.accent.primary }}>{action}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}
