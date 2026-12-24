/**
 * Итоги месяца у курьера.
 *
 * Стоят под рейсом: над ним первая точка уезжала за край экрана, а куда ехать,
 * смотрят каждые двадцать минут. Рядом с зарплатой — потому что довезённое и
 * рабочие дни и есть то, из чего она складывается.
 */
import React from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getCourierKpi } from "../../api";
import { useT } from "../../i18n";
import { formatMoney } from "../../store/branding";
import { Spacing } from "../../theme";
import { Figures } from "../director/Figures";
import { Group, IconTile, Row, SectionHead } from "../kit/Group";

export function MonthTotals() {
  const t = useT();
  const router = useRouter();
  // Не загрузились — блока нет: экран рабочий, и держать его из-за показателей
  // нельзя. Загруженное раньше сбой обновления не стирает.
  const { data } = useQuery({ queryKey: ["courierKpi", "month"], queryFn: () => getCourierKpi("month"), retry: false });
  if (!data) return null;
  return (
    <View testID="month-totals" style={{ paddingTop: Spacing.xl }}>
      <SectionHead title={t("Итоги месяца", "Oy yakuni")} action={t("Зарплата", "Oylik")} onAction={() => router.push("/salary")} />
      <View style={{ gap: Spacing.md }}>
        <Figures items={[
          { key: "done", label: t("Довезено", "Yetkazildi"), value: String(data.delivered) },
          { key: "failed", label: t("Сорвано", "Bajarilmadi"), value: String(data.failed) },
          // Ноль назначенных — это не «ноль процентов успеха», а «мерить нечего».
          { key: "rate", label: t("Успешных", "Muvaffaqiyat"), value: data.delivered + data.failed > 0 ? `${data.successRate}%` : "—" },
          { key: "days", label: t("Дней", "Kunlar"), value: String(data.workDays) },
        ]} />
        <Group><Row lead={<IconTile icon="dollar-sign" tone="green" />} title={t("Привезено денег", "Pul olib kelindi")} value={formatMoney(data.cashCollected)} /></Group>
      </View>
    </View>
  );
}
