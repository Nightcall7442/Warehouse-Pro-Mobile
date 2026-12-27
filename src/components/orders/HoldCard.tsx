/**
 * Заказ, который ждёт офиса: кто, кому, на сколько, почему — и две кнопки.
 *
 * Раньше в приложении на него можно было только посмотреть: подтвердить
 * получалось с сайта, и заказ стоял, пока директор не доедет до компьютера.
 */
import React from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { CompanyOrder } from "../../api";
import { useOrderDecision } from "../../hooks/useOrderDecision";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { clock, dayNumber, localDay, moment } from "../../lib/dates";
import { holdReasonShort } from "../../lib/hold-reason";
import { dots } from "../../lib/text";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { Row, StatePill } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";

export function HoldCard({ order, inDay }: { order: CompanyOrder; /** Стоит под шапкой своего дня: число уже написано там. */ inDay?: boolean }) {
  const router = useRouter();
  const colors = useThemeColors();
  const t = useT();
  const lang = useLang();
  const { approve, decline, sending, decided } = useOrderDecision(order);
  const today = useToday();
  const at = moment(order.createdAt);
  // Сегодняшнему хватает часов; вчерашний без числа выглядел бы свежим.
  const when = at && !inDay && localDay(order.createdAt) !== today ? `${dayNumber(at)}, ${clock(order.createdAt)}` : clock(order.createdAt);

  return (
    <View testID={`hold-${order.id}`}>
      <Row
        title={order.shopName ?? order.orderNumber} subtitle={dots(when, order.agentName ?? order.orderNumber)} value={formatMoney(order.total)}
        note={order.holdReason ? { text: holdReasonShort(order.holdReason, lang), color: colors.status.warningInk, lines: 4, wide: true } : undefined}
        side={decided ? <StatePill label={decided === "yes" ? t("Подтверждён", "Tasdiqlandi") : t("Отклонён", "Rad etildi")} tone={decided === "yes" ? "success" : "danger"} /> : undefined}
        onPress={() => router.push(`/order/${order.id}`)}
      />
      {decided ? null : (
        <View style={{ flexDirection: "row", gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.base }}>
          <MiniButton grow icon="check" label={t("Подтвердить", "Tasdiqlash")} onPress={approve} busy={sending === "yes"} disabled={sending !== null} testID={`hold-yes-${order.id}`} />
          <MiniButton grow tone="quiet" icon="x" label={t("Отклонить", "Rad etish")} onPress={decline} busy={sending === "no"} disabled={sending !== null} testID={`hold-no-${order.id}`} />
        </View>
      )}
    </View>
  );
}
