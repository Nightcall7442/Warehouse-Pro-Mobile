/** Что с заказом пошло не так: возили и не довезли, вернули, магазин не согласился. Без этого агент узнаёт причину звонком курьеру. */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { OrderDetail } from "../../api";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { whenAt } from "../../lib/dates";
import { returnReasonText } from "../../lib/return-reason";
import { dots } from "../../lib/text";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { Group } from "../kit/Group";

type Troubled = Pick<OrderDetail, "deliveryFailures" | "shopDisputedAt" | "shopDisputeNote" | "deliveryResult" | "deliveredAt" | "courier" | "items">;

export function OrderTroubles({ order }: { order: Troubled }) {
  const colors = useThemeColors();
  const t = useT();
  const lang = useLang();
  const today = useToday();
  // Сервер постарше поля не присылает — тогда и сказать нечего.
  const rows = [
    ...(order.deliveryResult === "returned" ? [{
      key: "back", what: t("Магазин вернул заказ", "Do'kon buyurtmani qaytardi"), why: returnReasonText(order.items.find(i => i.returnReason)?.returnReason, lang),
      when: dots(order.deliveredAt ? whenAt(order.deliveredAt, lang, today) : null, order.courier?.name), bad: false,
    }] : []),
    ...(order.shopDisputedAt ? [{ key: "dispute", what: t("Магазин не согласен с доставкой", "Do'kon yetkazishga rozi emas"), why: order.shopDisputeNote, when: whenAt(order.shopDisputedAt, lang, today), bad: true }] : []),
    ...(order.deliveryFailures ?? []).map(f => ({ key: `f${f.id}`, what: t("Не довезли", "Yetkazilmadi"), why: f.reason, when: dots(whenAt(f.at, lang, today), f.courierName), bad: false })),
  ];
  if (rows.length === 0) return null;
  return (
    <Group testID="order-failures">
      {rows.map(r => (
        <View key={r.key} style={{ flexDirection: "row", gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}>
          <Feather name="alert-triangle" size={17} color={r.bad ? colors.status.dangerInk : colors.status.warningInk} style={{ marginTop: 2 }} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, lineHeight: 21, color: colors.text.primary }}>{r.what}{r.why ? `: ${r.why}` : ""}</Text>
            <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{r.when}</Text>
          </View>
        </View>
      ))}
    </Group>
  );
}
