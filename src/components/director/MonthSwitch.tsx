/** Месяц и стрелки вокруг него. Вперёд дальше текущего не пускает, если не разрешили. */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { monthTitle } from "../../lib/months";
import { dayDate } from "../../lib/team-plans";
import { useThemeColors } from "../../store/theme";
import { Radii, Typography } from "../../theme";
import { PressableScale } from "../Animated";

/** Дальше трёх лет сервер зарплату не считает. */
const FAR = 36;

export function MonthSwitch({ back, onChange, ahead = 0, far = FAR }: { back: number; onChange: (back: number) => void; /** На сколько месяцев назад есть что смотреть. */ far?: number; /** На сколько месяцев вперёд можно: норму ставят заранее. */ ahead?: number }) {
  const t = useT();
  const lang = useLang();
  const today = dayDate(useToday());
  const colors = useThemeColors();
  const arrow = (icon: "chevron-left" | "chevron-right", label: string, to: number, off: boolean) => (
    <PressableScale onPress={() => onChange(to)} disabled={off} haptic="selection" accessibilityLabel={label} testID={`month-${icon === "chevron-left" ? "prev" : "next"}`}
      style={{ width: 44, height: 44, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", opacity: off ? 0.35 : 1 }}>
      <Feather name={icon} size={22} color={colors.text.primary} />
    </PressableScale>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      {arrow("chevron-left", t("Прошлый месяц", "Oldingi oy"), back + 1, back >= Math.min(far, FAR))}
      <Text accessibilityLiveRegion="polite" numberOfLines={1} style={{ flex: 1, textAlign: "center", fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary }}>{monthTitle(back, lang, today)}</Text>
      {arrow("chevron-right", t("Следующий месяц", "Keyingi oy"), back - 1, back <= -ahead)}
    </View>
  );
}
