/** Количество: меньше, сколько есть, больше. */
import React from "react";
import { Text, View } from "react-native";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { useT } from "../../i18n";
import { MiniButton } from "./MiniButton";

export function Stepper({ value, onLess, onMore, lessOff, moreOff, testID }: {
  /** Как показать: «3 шт». */
  value: string;
  onLess: () => void; onMore: () => void;
  lessOff?: boolean; moreOff?: boolean;
  testID?: string;
}) {
  const colors = useThemeColors();
  const t = useT();
  const off = { opacity: 0.4 };
  return (
    <View testID={testID} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
      <MiniButton tone="quiet" icon="minus" height={44} accessibilityLabel={t("Меньше", "Kamroq")} onPress={onLess} disabled={lessOff} style={lessOff && off} />
      <Text accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, textAlign: "center", fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{value}</Text>
      <MiniButton tone="quiet" icon="plus" height={44} accessibilityLabel={t("Больше", "Ko'proq")} onPress={onMore} disabled={moreOff} style={moreOff && off} />
    </View>
  );
}
