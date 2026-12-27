/** Строка расчёта: что, на сколько и как получилось. Итог — под чертой и крупнее. */
import React from "react";
import { Text, View } from "react-native";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";

export function SumLine({ label, value, note, color, total, strong }: {
  label: string; value: string;
  /** Как посчитано: «118 × 15 000». */
  note?: string;
  color?: string;
  total?: boolean; strong?: boolean;
}) {
  const colors = useThemeColors();
  const bold = total || strong;
  return (
    // Не уместились рядом — сумма уходит под строку: с крупным шрифтом она рвала слово «Себестоимост-ь».
    // Растягивать название нельзя: единственному, кто и растёт, и сжимается, телефон (Yoga) не отводит
    // места заранее, и строка не переносится никогда. В браузере переносится — там поломки не видно.
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", columnGap: Spacing.md, rowGap: 2, paddingVertical: 7, ...(total ? { marginTop: 6, paddingTop: 13, borderTopWidth: 1, borderTopColor: colors.border.subtle } : null) }}>
      <View style={{ flexShrink: 1, maxWidth: "100%" }}>
        <Text style={{ fontFamily: bold ? Typography.fontSemibold : Typography.fontRegular, fontSize: Typography.size.md, lineHeight: 21, color: bold ? colors.text.primary : colors.text.secondary }}>{label}</Text>
        {note ? <Text style={{ fontFamily: Typography.fontRegular, fontSize: 12.5, lineHeight: 17, color: colors.text.tertiary, fontVariant: ["tabular-nums"] }}>{note}</Text> : null}
      </View>
      <Text style={{ flexShrink: 0, marginLeft: "auto", fontFamily: total ? Typography.fontExtraBold : bold ? Typography.fontBold : Typography.fontSemibold, fontSize: total ? Typography.size.lg : Typography.size.md, lineHeight: total ? 23 : 21, color: color ?? colors.text.primary, fontVariant: ["tabular-nums"] }}>{value}</Text>
    </View>
  );
}
