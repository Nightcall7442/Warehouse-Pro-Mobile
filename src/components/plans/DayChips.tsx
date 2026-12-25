/** На какой день: сегодня, завтра и дальше — или дни вокруг открытого, если он далеко. */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useLang, useT } from "../../i18n";
import { dayLong } from "../../lib/dates";
import { dayDate, visitDays } from "../../lib/team-plans";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { BoxView } from "../kit/BoxView";

export function DayChips({ value, today, around, onChange, except, wrap }: {
  value: string | null; today: string; /** День, открытый на экране. */ around: string; onChange: (day: string) => void;
  /** День, на котором визит уже стоит. */
  except?: string;
  /** Рядами, а не одной лентой вбок. */
  wrap?: boolean;
}) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const days = useMemo(() => visitDays(today, around, lang).filter(d => d.date !== except), [today, around, lang, except]);
  const strip = useRef<ScrollView>(null);
  // Выбранный день может стоять за правым краем — лента встаёт на него.
  const [at, setAt] = useState<number>();
  useEffect(() => { if (at !== undefined) strip.current?.scrollTo({ x: Math.max(0, at - Spacing.lg), animated: false }); }, [at]);
  const chips = days.map(d => {
    const on = d.date === value;
    return (
      <BoxView key={d.date} onBox={box => { if (on && !wrap) setAt(box.x); }}><PressableScale testID={`chip-${d.date}`} onPress={() => { if (!on) onChange(d.date); }} haptic={on ? "none" : "selection"} accessibilityRole="radio" accessibilityState={{ checked: on }}
        accessibilityLabel={dayLong(dayDate(d.date), lang)} hitSlop={{ top: 2, bottom: 2, left: 2, right: 2 }}
        style={{ minHeight: 40, minWidth: 64, alignItems: "center", justifyContent: "center", paddingHorizontal: Spacing.base, borderRadius: Radii.full, backgroundColor: on ? colors.brand.primary : colors.bg.card }}>
        <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: on ? colors.brand.ink : colors.text.primary, fontVariant: ["tabular-nums"] }}>{d.label}</Text>
      </PressableScale></BoxView>
    );
  });
  const label = t("День визита", "Tashrif kuni");
  if (wrap) return <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm }}>{chips}</View>;
  return (
    <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel={label}
      style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: 2 }}>{chips}</ScrollView>
  );
}
