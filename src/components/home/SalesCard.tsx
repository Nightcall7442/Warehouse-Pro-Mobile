/** «Динамика продаж»: сумма периода и столбик на каждый день; выбранный день называет свою. */
import React, { useState } from "react";
import { Text, View } from "react-native";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { useLang, useT } from "../../i18n";
import { Radii, Spacing, Typography, soft } from "../../theme";
import type { SalesDay } from "../../lib/sales-days";
import { dayKey, dayLong, dayNumber, dayShort } from "../../lib/dates";
import { plural } from "../../lib/plural";
import { Money } from "../kit/Money";
import { DayBars } from "../kit/DayBars";

export function SalesCard({ days, period, children }: {
  days: readonly SalesDay[];
  /** «за 7 дней», «за декабрь» */
  period: string;
  /** Переключатель периода, если он есть. */
  children?: React.ReactNode;
}) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const lang = useLang();
  // Помним день, а не номер: сменили период — тот же день остаётся выбранным, если он есть и там.
  const [chosen, setChosen] = useState<string | null>(null);
  const at = days.findIndex(d => dayKey(d.at) === chosen);
  const day = at >= 0 ? days[at] : null;
  const sum = day ? day.sum : days.reduce((acc, d) => acc + d.sum, 0);
  const orders = day ? day.orders : days.some(d => d.orders !== undefined) ? days.reduce((acc, d) => acc + (d.orders ?? 0), 0) : undefined;
  const words = [
    day ? dayLong(day.at, lang) : period,
    orders === undefined ? null : t(`${orders} ${plural(orders, "заказ", "заказа", "заказов")}`, `${orders} ta buyurtma`),
  ].filter(Boolean).join(" · ");

  return (
    <View style={{ padding: 18, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: colors.bg.card, ...soft(isDark).raised }}>
      <Text accessibilityRole="header" style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: colors.text.primary }}>{t("Динамика продаж", "Sotuvlar dinamikasi")}</Text>
      {children ? <View style={{ marginTop: Spacing.md }}>{children}</View> : null}
      <Money value={sum} size={28} color={colors.text.primary} unitColor={colors.text.tertiary} style={{ marginTop: Spacing.md }} />
      <Text numberOfLines={1} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, marginBottom: Spacing.lg }}>{words}</Text>
      <DayBars label={t("Продажи по дням", "Kunlar bo'yicha sotuv")} selected={at} onSelect={i => setChosen(i < 0 ? null : dayKey(days[i].at))}
        days={days.map(d => ({ key: dayKey(d.at), tick: days.length > 8 ? dayNumber(d.at) : dayShort(d.at, lang), full: dayLong(d.at, lang), value: d.sum }))} />
      {/* Выручка дня вверху считает все заказы, эта карточка — только доставленные: без этих слов числа читались бы как спор. */}
      <Text style={{ fontFamily: Typography.fontRegular, fontSize: 12, lineHeight: 16, color: colors.text.tertiary, marginTop: Spacing.sm }}>{t("Сумма — по доставленным заказам", "Summa — yetkazilgan buyurtmalar bo'yicha")}</Text>
    </View>
  );
}
