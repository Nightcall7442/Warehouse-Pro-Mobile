/**
 * Неделя одной полосой: день — касание, неделя — стрелка.
 *
 * Вместо «‹ 24 декабря ›»: до пятницы было три нажатия по кнопке в 28 точек, и
 * подпись оставалась русской в узбекском приложении.
 */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useLang, useT } from "../../i18n";
import { dayLong, dayShort } from "../../lib/dates";
import { dayDate, shiftDay, weekOf } from "../../lib/team-plans";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";

const HEIGHT = 52;

export function WeekStrip({ day, today, onChange }: { day: string; today: string; onChange: (day: string) => void }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const arrow = (icon: "chevron-left" | "chevron-right", label: string, by: number) => (
    <PressableScale onPress={() => onChange(shiftDay(day, by))} haptic="selection" accessibilityLabel={label} testID={by < 0 ? "week-prev" : "week-next"}
      hitSlop={{ top: 4, bottom: 4, left: by < 0 ? 8 : 4, right: by < 0 ? 4 : 8 }} style={{ width: 32, height: HEIGHT, alignItems: "center", justifyContent: "center" }}>
      <Feather name={icon} size={20} color={colors.text.secondary} />
    </PressableScale>
  );
  return (
    <View testID="week-strip" style={{ flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: Spacing.xs, paddingBottom: Spacing.sm }}>
      {arrow("chevron-left", t("Прошлая неделя", "Oldingi hafta"), -7)}
      {weekOf(day).map(d => {
        const at = dayDate(d);
        const on = d === day, now = d === today;
        const ink = on ? colors.brand.ink : now ? colors.accent.primary : colors.text.primary;
        return (
          <PressableScale key={d} testID={`day-${d}`} onPress={() => { if (!on) onChange(d); }} haptic={on ? "none" : "selection"} accessibilityRole="radio" accessibilityState={{ checked: on }}
            accessibilityLabel={now ? t(`Сегодня, ${dayLong(at, lang)}`, `Bugun, ${dayLong(at, lang)}`) : dayLong(at, lang)} hitSlop={{ top: 2, bottom: 2, left: 0, right: 0 }}
            style={{ flex: 1, height: HEIGHT, borderRadius: Radii.md, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.brand.primary : undefined }}>
            <Text maxFontSizeMultiplier={1.15} style={{ fontFamily: Typography.fontMedium, fontSize: 12.5, lineHeight: 17, color: on || now ? ink : colors.text.secondary }}>{dayShort(at, lang)}</Text>
            <Text maxFontSizeMultiplier={1.15} style={{ fontFamily: on || now ? Typography.fontExtraBold : Typography.fontSemibold, fontSize: 17, lineHeight: 23, color: ink, fontVariant: ["tabular-nums"] }}>{at.getDate()}</Text>
          </PressableScale>
        );
      })}
      {arrow("chevron-right", t("Следующая неделя", "Keyingi hafta"), 7)}
    </View>
  );
}
