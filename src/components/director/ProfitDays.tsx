/** Выручка месяца по дням: столбик можно нажать, тогда карточка говорит о нём. */
import React, { useState } from "react";
import { Text, View } from "react-native";
import type { Pnl } from "../../api";
import { useLang, useT } from "../../i18n";
import { dayLong, dayNumber, moment } from "../../lib/dates";
import { spanWords } from "../../lib/months";
import { dots } from "../../lib/text";
import { formatMoney } from "../../store/branding";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { DayBars } from "../kit/DayBars";
import { Money } from "../kit/Money";

export function ProfitDays({ pnl, title }: { pnl: Pnl; /** «за декабрь» */ title: string }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const [chosen, setChosen] = useState<string | null>(null);
  const points = pnl.series.points;
  // Один столбик — не график: он повторил бы сумму сверху.
  if (points.length < 2) return null;
  const at = points.findIndex(p => p.start === chosen);
  const point = at >= 0 ? points[at] : null;
  const words = (p: { start: string; end: string }) => { const d = moment(p.start); return p.start === p.end && d ? dayLong(d, lang) : spanWords({ from: p.start, to: p.end }, lang); };
  return (
    <View style={{ padding: 18, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: colors.bg.card, ...soft(isDark).raised }}>
      <Text accessibilityRole="header" style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: colors.text.primary }}>{t("Выручка по дням", "Kunlik tushum")}</Text>
      <Money value={point ? point.revenue : pnl.current.revenue} size={28} color={colors.text.primary} unitColor={colors.text.tertiary} style={{ marginTop: Spacing.sm }} />
      <Text numberOfLines={1} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, marginBottom: Spacing.lg }}>
        {point ? dots(words(point), (point.netProfit >= 0 ? t("прибыль", "foyda") : t("убыток", "zarar")) + " " + formatMoney(Math.abs(point.netProfit))) : title}
      </Text>
      <DayBars label={t("Выручка по дням", "Kunlik tushum")} selected={at} onSelect={i => setChosen(i < 0 ? null : points[i].start)}
        days={points.map(p => { const d = moment(p.start); return { key: p.start, tick: d ? dayNumber(d) : p.start, full: words(p), value: p.revenue }; })} />
    </View>
  );
}
