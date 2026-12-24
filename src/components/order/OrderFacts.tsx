/** Кто вёл заказ, чем платят и что агент дописал словами. */
import React from "react";
import { Text, View } from "react-native";
import type { OrderDetail } from "../../api";
import { useLang, useT } from "../../i18n";
import { dateTime } from "../../lib/dates";
import { paymentMethodLabel } from "../../lib/order-status";
import { callPhone } from "../../lib/outside";
import { useAuthStore } from "../../store/auth";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { FactRow } from "../kit/FactRow";
import { Group, SectionHead } from "../kit/Group";

export function OrderFacts({ order }: { order: OrderDetail }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const me = useAuthStore(s => s.user?.id);
  const { agent, courier } = order;
  const said = [
    { key: "agent", title: t("Примечание", "Izoh"), text: order.notes?.trim() },
    // Записывалось и не показывалось нигде: «две мятые, заменим в пятницу» агент узнавал от магазина.
    { key: "courier", title: t("Комментарий курьера", "Kuryer izohi"), text: order.deliveryNotes?.trim() },
  ].filter(s => s.text);
  // Позвонить агенту — тому, кто открыл не свой заказ: курьеру у закрытого магазина, директору.
  const phone = agent && agent.id !== me ? agent.phone : null;
  const rows = [
    agent ? <FactRow key="agent" icon="user" label={t("Агент", "Agent")} value={agent.name} onPress={phone ? () => callPhone(phone) : undefined} /> : null,
    courier ? <FactRow key="courier" icon="truck" label={t("Курьер", "Kuryer")} value={courier.name} /> : null,
    order.paymentMethod ? <FactRow key="pay" icon="credit-card" label={t("Оплата", "To'lov")} value={paymentMethodLabel(order.paymentMethod)} /> : null,
    // Заказ стоит в дне, когда его набрали; без этой строки «утром оформил, а у вас его не было» — спор на пустом месте.
    order.receivedAt ? <FactRow key="late" icon="wifi-off" label={t("Набран без связи, дошёл", "Aloqasiz yozilgan, yetib keldi")} value={dateTime(order.receivedAt, lang)} /> : null,
  ].filter(row => row !== null);
  return (
    <>
      {rows.length ? <View><SectionHead title={t("О заказе", "Buyurtma haqida")} /><Group testID="order-facts">{rows}</Group></View> : null}
      {said.map(s => (
        <View key={s.key}>
          <SectionHead title={s.title} />
          <Group><Text selectable style={{ padding: Spacing.lg, fontFamily: Typography.fontRegular, fontSize: Typography.size.md, lineHeight: 22, color: colors.text.primary }}>{s.text}</Text></Group>
        </View>
      ))}
    </>
  );
}
