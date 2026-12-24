/** Точка маршрута: пройдена, следующая, впереди, отложена. */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors } from "../../store/theme";
import { Typography } from "../../theme";
import { useWell } from "../kit/tone";

export function RouteMark({ n, status, next = false }: { n: number; status: string; next?: boolean }) {
  const colors = useThemeColors();
  const well = useWell();
  const [bg, ink] =
    status === "visited" ? [colors.status.successDim, colors.status.successInk]
    : status === "skipped" ? [colors.status.warningDim, colors.status.warningInk]
    : next ? [colors.brand.primary, colors.brand.ink]
    : [well, colors.text.secondary];
  return (
    <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: bg }}>
      {status === "visited" ? <Feather name="check" size={17} color={ink} />
        : status === "skipped" ? <Feather name="clock" size={16} color={ink} />
        : <Text maxFontSizeMultiplier={1.1} style={{ fontFamily: Typography.fontBold, fontSize: 14, color: ink, fontVariant: ["tabular-nums"] }}>{n}</Text>}
    </View>
  );
}
