/** Ряд плиток-действий: цветной знак и слово под ним. Места делят поровну. */
import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { useThemeColors } from "../../store/theme";
import { Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { IconTile } from "./Group";
import type { Tone } from "./tone";
import { FitText } from "./FitText";

export interface Tile { key: string; icon: React.ComponentProps<typeof IconTile>["icon"]; tone: Tone; label: string; onPress: () => void; disabled?: boolean }

export function TileRow({ items, size = 46, lines = 1, style }: {
  items: readonly Tile[]; size?: number;
  /** Две — когда среди подписей есть длинная: иначе от неё остаётся «Не доставл…». Одно слово на две не рвётся. */
  lines?: 1 | 2;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useThemeColors();
  return (
    <View style={[{ flexDirection: "row" }, style]}>
      {items.map(i => (
        <PressableScale key={i.key} onPress={i.onPress} disabled={i.disabled} accessibilityLabel={i.label} hitSlop={{ top: 8, bottom: 8, left: 0, right: 0 }} style={{ flex: 1, alignItems: "center", gap: 7, paddingHorizontal: 2 }}>
          <IconTile icon={i.icon} tone={i.tone} size={size} />
          <View style={{ alignItems: "center", maxWidth: "100%" }}>
            {(lines === 2 ? i.label.split(" ") : [i.label]).map(part => (
              <FitText key={part} side="center" maxFontSizeMultiplier={1.2} style={{ fontFamily: Typography.fontMedium, fontSize: 12.5, lineHeight: 16, color: colors.text.primary }}>{part}</FitText>
            ))}
          </View>
        </PressableScale>
      ))}
    </View>
  );
}
