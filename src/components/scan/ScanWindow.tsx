/** Прицел: светлое окно среди затемнения и уголки. Штрих-код широкий — окно тоже. */
import React from "react";
import { useWindowDimensions, View, type ViewStyle } from "react-native";
import { useContentWidth } from "../../hooks/useContentWidth";
import { Radii } from "../../theme";

const CORNERS: ViewStyle[] = [
  { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: Radii.xl },
  { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: Radii.xl },
  { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: Radii.xl },
  { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: Radii.xl },
];

export function ScanWindow({ top, color }: { top: number; /** Уголки отвечают на код: нашёлся, не нашёлся. */ color: string }) {
  const { height: screenH } = useWindowDimensions();
  const screenW = useContentWidth();
  const width = Math.min(screenW * 0.8, 360);
  const height = Math.round(width * 0.58);
  const left = (screenW - width) / 2;
  // Затемнение — рамка шире экрана: так у окна круглые углы одним слоем.
  const shade = Math.max(screenW, screenH);
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden" }}>
      <View style={{ position: "absolute", top: top - shade, left: left - shade, width: width + shade * 2, height: height + shade * 2, borderWidth: shade, borderRadius: shade + Radii.xl, borderColor: "rgba(0,0,0,0.5)" }} />
      <View style={{ position: "absolute", top, left, width, height }}>
        {CORNERS.map((corner, i) => <View key={i} style={[{ position: "absolute", width: 34, height: 34, borderColor: color }, corner]} />)}
      </View>
    </View>
  );
}
