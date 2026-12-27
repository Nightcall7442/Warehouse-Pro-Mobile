/**
 * «Нет связи — показано то, что загрузили в 09:40».
 *
 * Маршрут, который уже был на экране, при сбое обновления остаётся: он нужен
 * именно там, где связи нет. Но выдавать его за свежий нельзя — за это время
 * точку могли снять или добавить.
 */
import React from "react";
import { View, Text } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useToday } from "../hooks/useToday";
import { Typography } from "../theme";
import { useThemeColors } from "../store/theme";
import { useLang, useT } from "../i18n";
import { dayKey } from "../lib/dates";

export function StaleNote({ at }: { at: number }) {
  const colors = useThemeColors();
  const t = useT();
  const lang = useLang();
  const today = useToday();
  const loaded = new Date(at);
  const locale = lang === "uz" ? "uz-Latn-UZ" : "ru-RU";
  const time = loaded.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  // Вчерашний список с одним временем читался бы как сегодняшний.
  const when = dayKey(loaded) === today ? time : `${loaded.toLocaleDateString(locale)} ${time}`;
  return (
    <View testID="stale-note" style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8 }}>
      <Feather name="wifi-off" size={13} color={colors.status.warning} />
      <Text style={{ flex: 1, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.secondary }}>
        {t(`Обновить не удалось. Показано загруженное: ${when}`, `Yangilab bo'lmadi. Yuklangan ma'lumot: ${when}`)}
      </Text>
    </View>
  );
}
