/** Сумма крупно, знак валюты мельче: читают число, а «сум» и так известно. */
import React from "react";
import { Text, type StyleProp, type ViewStyle } from "react-native";
import { useBrandingStore, useCurrencySymbol } from "../../store/branding";
import { Typography } from "../../theme";
import { FitText } from "./FitText";

export function Money({ value, size, unitSize = Math.round(size * 0.52), color, unitColor, style }: {
  value: number; size: number; unitSize?: number; color: string; unitColor?: string; style?: StyleProp<ViewStyle>;
}) {
  const symbol = useCurrencySymbol();
  const before = useBrandingStore(s => s.branding.symbolPosition === "before");
  const unit = <Text style={{ fontFamily: Typography.fontSemibold, fontSize: unitSize, letterSpacing: 0, color: unitColor ?? color }}>{symbol}</Text>;
  return (
    // Длинная сумма или крупный шрифт телефона: строка ужимается, а не рвётся на две.
    <FitText box={style} style={{ fontFamily: Typography.fontExtraBold, fontSize: size, lineHeight: Math.round(size * 1.24), letterSpacing: -0.5, color, fontVariant: ["tabular-nums"] }}>
      {before ? <>{unit} </> : null}
      {Number.isFinite(value) ? value.toLocaleString("ru") : "0"}
      {before ? null : <> {unit}</>}
    </FitText>
  );
}
