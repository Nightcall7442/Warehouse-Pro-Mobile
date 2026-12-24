/**
 * Что уже отдали на руки — и «Получил».
 *
 * Подтверждение ничего не меняет в деньгах: они ушли из кассы при выдаче.
 * Поэтому «не подтверждено» — спокойное состояние, без красного: человек
 * откроет телефон вечером.
 */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { confirmPayout, type MyPayout } from "../../api";
import { useLang, useT } from "../../i18n";
import { dayMonth, moment, monthName } from "../../lib/dates";
import { errorText } from "../../lib/error-text";
import { dots } from "../../lib/text";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { notify } from "../../store/toast";
import { Spacing, Typography } from "../../theme";
import { haptic } from "../../lib/haptics";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, Row, SectionHead } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";

const CONFIRM = ["confirmPayout"];

export function PayoutsGroup({ payouts, past, onRetry }: { /** Нет — выдачи не загрузились. */ payouts: readonly MyPayout[] | undefined; past: boolean; onRetry: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const confirm = useMutation({
    mutationKey: CONFIRM,
    mutationFn: confirmPayout,
    onSuccess: () => {
      haptic("success");
      notify.success(t("Получение подтверждено", "Olinganligi tasdiqlandi"));
      return qc.invalidateQueries({ queryKey: ["myPayouts"] });
    },
    onError: e => notify.error(errorText(e)),
  });
  return (
    <View>
      <SectionHead title={t("Выдано на руки", "Qo'lga berilgan")} />
      <Group testID="payouts">
        {!payouts ? (
          // Молчание здесь читалось «денег не давали» — а их просто не удалось прочитать.
          <EmptyNote compact icon="wifi-off" tone="amber" title={t("Выдачи не загрузились", "To'lovlar yuklanmadi")} action={t("Повторить", "Qayta urinish")} onAction={onRetry} />
        ) : payouts.length === 0 ? (
          <EmptyNote compact icon="credit-card" title={past ? t("В том месяце выдач не было", "O'sha oyda to'lovlar bo'lmadi") : t("В этом месяце выдач не было", "Bu oyda to'lovlar bo'lmadi")} />
        ) : payouts.map(p => <Payout key={p.id} payout={p} busy={confirm.isPending && confirm.variables === p.id} onConfirm={() => { if (!qc.isMutating({ mutationKey: CONFIRM })) confirm.mutate(p.id); }} />)}
      </Group>
    </View>
  );
}

function Payout({ payout: p, busy, onConfirm }: { payout: MyPayout; busy: boolean; onConfirm: () => void }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const at = moment(p.paidAt);
  // Сентябрь, выданный в октябре, остаток октября не уменьшает — потому и подписан.
  const forMonth = p.inPeriod === false && p.forDay ? monthName(new Date(`${p.forDay}T00:00:00`), lang) : null;
  return (
    <Row
      testID={`payout-${p.id}`} title={formatMoney(p.amount)}
      note={{
        text: dots(at && dayMonth(at, lang), p.kind === "advance" && t("аванс", "avans"), forMonth && t(`за ${forMonth}`, `${forMonth} uchun`), p.note),
        color: colors.text.secondary, lines: 3,
      }}
      side={p.confirmedAt ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.xs }}>
          <Feather name="check" size={14} color={colors.status.successInk} />
          <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, color: colors.status.successInk }}>{t("подтверждено", "tasdiqlandi")}</Text>
        </View>
      ) : <MiniButton tone="solid" icon="check" label={t("Получил", "Oldim")} busy={busy} onPress={onConfirm} accessibilityLabel={t("Подтвердить получение денег", "Pul olinganini tasdiqlash")} />}
    />
  );
}
