/** Заголовок дня в ленте заказов: какой день, сколько заказов и на сколько. */
import React from "react";
import { Text, View } from "react-native";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { dayKey, dayMonth, dayShort } from "../../lib/dates";
import { plural } from "../../lib/plural";
import { shiftDay } from "../../lib/team-plans";
import { dots } from "../../lib/text";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";

export function DayHead({ at, count, sum }: {
  at: Date | null;
  /** null — день загружен не весь, и число было бы меньше настоящего. */
  count: number | null;
  sum: number | null;
}) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const today = useToday();
  const day = at && dayKey(at);
  const title = !at ? t("Без даты", "Sanasiz") : day === today ? t("Сегодня", "Bugun") : day === shiftDay(today, -1) ? t("Вчера", "Kecha") : `${dayMonth(at, lang)}, ${dayShort(at, lang)}`;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 40, paddingHorizontal: Spacing.xs, paddingTop: Spacing.xs, backgroundColor: colors.bg.primary }}>
      <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary }}>{title}</Text>
      {count === null ? null : (
        <Text numberOfLines={1} style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.secondary, fontVariant: ["tabular-nums"] }}>
          {dots(t(`${count} ${plural(count, "заказ", "заказа", "заказов")}`, `${count} ta`), sum ? formatMoney(sum) : null)}
        </Text>
      )}
    </View>
  );
}
