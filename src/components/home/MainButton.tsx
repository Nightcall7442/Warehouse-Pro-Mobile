/** Главное действие экрана — одно, во всю ширину, цветом кнопки арендатора. */
import React from "react";
import { Text } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors } from "../../store/theme";
import { Typography } from "../../theme";
import { PressableScale } from "../Animated";

export function MainButton({ icon, label, onPress }: { icon: keyof typeof Feather.glyphMap; label: string; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <PressableScale onPress={onPress} haptic="medium" style={{
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, minHeight: 58, borderRadius: 18, borderCurve: "continuous",
      backgroundColor: colors.brand.cta,
    }}>
      <Feather name={icon} size={22} color={colors.brand.ctaInk} />
      <Text style={{ fontFamily: Typography.fontBold, fontSize: 17, color: colors.brand.ctaInk }}>{label}</Text>
    </PressableScale>
  );
}
