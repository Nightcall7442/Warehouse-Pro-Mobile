import React from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import Feather from "@expo/vector-icons/Feather";
import { useQuery } from "@tanstack/react-query";
import { getCourierKpi } from "../../api";
import { useT } from "../../i18n";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { Card } from "../ui";

/**
 * Итоги месяца у курьера.
 *
 * ── Почему отдельно от строки «Ожидают · В пути» ────────────────────────────
 *
 * Строка под заголовком считает СЕГОДНЯШНИЙ маршрут: сколько ждёт, сколько
 * в пути. Это вопрос «что я ещё не сделал». А «сколько я отвёз за месяц» —
 * вопрос про работу целиком, и по сегодняшнему дню на него не ответить.
 *
 * ── Почему внизу списка ─────────────────────────────────────────────────────
 *
 * Блок стоял над маршрутом вместе с двумя кольцами: первая точка уезжала за
 * край экрана, и курьер каждое утро листал мимо итогов месяца, чтобы увидеть,
 * куда ехать. Итоги нужны раз в день, точка — каждые двадцать минут.
 *
 * ── Почему рядом с зарплатой ────────────────────────────────────────────────
 *
 * Довезённое и рабочие дни — ровно те числа, из которых складывается его
 * выплата (ставка × довезённое, суточные × дни). Видеть их порознь значит
 * заставлять человека сверять два экрана, чтобы проверить свои деньги.
 */
export function MonthTotals() {
  const colors = useThemeColors();
  const t = useT();
  const router = useRouter();

  // Не загрузились — блока нет: экран рабочий, и держать его из-за показателей
  // нельзя. Загруженное раньше сбой обновления не стирает.
  const { data } = useQuery({ queryKey: ["courierKpi", "month"], queryFn: () => getCourierKpi("month"), retry: false });

  if (!data) return null;

  const cells = [
    { label: t("Довезено", "Yetkazildi"), value: String(data.delivered) },
    { label: t("Сорвано", "Bajarilmadi"), value: String(data.failed) },
    // Ноль назначенных — это не «ноль процентов успеха», а «мерить нечего».
    { label: t("Успешных", "Muvaffaqiyatli"), value: data.delivered + data.failed > 0 ? `${data.successRate}%` : "—" },
    { label: t("Рабочих дней", "Ish kunlari"), value: String(data.workDays) },
  ];

  return (
    <Card style={{ marginTop: 4, marginBottom: 12 }} onPress={() => router.push("/salary")}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: Spacing.md }}>
        <Text style={{
          fontFamily: Typography.fontMedium, fontSize: Typography.size.xs,
          letterSpacing: 1.5, textTransform: "uppercase", color: colors.text.muted,
        }}>
          {t("Итоги месяца", "Oy yakuni")}
        </Text>
        <Feather name="chevron-right" size={16} color={colors.text.tertiary} />
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: Spacing.md }}>
        {cells.map((c) => (
          <View key={c.label} style={{ width: "50%" }}>
            <Text style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.lg, color: colors.text.primary }}>
              {c.value}
            </Text>
            <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.text.tertiary, marginTop: 2 }}>
              {c.label}
            </Text>
          </View>
        ))}
      </View>

      <View style={{ marginTop: Spacing.md, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: colors.border.subtle, flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.secondary }}>
          {t("Привезено денег", "Pul olib kelindi")}
        </Text>
        <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.sm, color: colors.text.primary }}>
          {formatMoney(data.cashCollected)}
        </Text>
      </View>
    </Card>
  );
}
