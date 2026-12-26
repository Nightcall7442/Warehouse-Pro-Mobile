/** Что в заказе, который ещё на телефоне: почему он здесь, товары, сумма и договорённости. */
import React, { useState } from "react";
import { Text, View } from "react-native";
import { skipToken, useQuery } from "@tanstack/react-query";
import type { Product } from "../../api";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { whenAt } from "../../lib/dates";
import { linePrice, lineTotal, offlineOrderTotal } from "../../lib/order-money";
import { paymentMethodLabel } from "../../lib/order-status";
import { formatPromise } from "../../lib/promised-delivery";
import { queuedLines } from "../../lib/queued-lines";
import { dayDate } from "../../lib/team-plans";
import { formatQty, unitShort } from "../../lib/units";
import { formatMoney } from "../../store/branding";
import type { OfflineOrder } from "../../store/offline";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { SumLine } from "../director/SumLine";
import { FactRow } from "../kit/FactRow";
import { Group, Row } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { Sheet } from "../kit/Sheet";

export function QueuedOrderWindow({ order, why, bad, onFix, onClose }: {
  order: OfflineOrder | null;
  /** Почему заказ ещё здесь. */
  why: string;
  /** Сам не уйдёт — его надо исправить. */
  bad: boolean;
  onFix: (order: OfflineOrder) => void;
  onClose: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const today = useToday();
  // Окно ещё уезжает, а заказ уже ушёл на сервер: содержимое держит последний.
  const [shown, setShown] = useState({ order, why, bad });
  if (order && (order !== shown.order || why !== shown.why || bad !== shown.bad)) setShown({ order, why, bad });
  const { data: goods } = useQuery<Product[]>({ queryKey: ["products"], queryFn: skipToken });
  const it = shown.order;
  const { notes, paymentMethod, promisedDeliveryAt } = it?.input ?? {};
  return (
    <Sheet
      visible={order !== null} onClose={onClose} testID="queued-order" title={it?.shopName} subtitle={it ? whenAt(it.createdAt, lang, today) : undefined}
      footer={it && shown.bad ? (
        <View style={{ flexDirection: "row" }}>
          <MiniButton testID="queued-fix" tone="solid" grow height={50} icon="edit-2" label={t("Исправить", "Tuzatish")} onPress={() => onFix(it)} />
        </View>
      ) : undefined}
    >
      {it ? (
        <View style={{ gap: Spacing.lg, paddingBottom: Spacing.sm }}>
          <Text testID="queued-why" style={{ paddingHorizontal: Spacing.xs, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: shown.bad ? colors.status.dangerInk : colors.status.warningInk }}>
            {shown.why}
          </Text>
          <Group testID="queued-goods">
            {queuedLines(it).map(l => (
              <Row
                key={l.productId} titleLines={2} title={l.name || goods?.find(p => p.id === l.productId)?.name || t(`Товар № ${l.productId}`, `Tovar № ${l.productId}`)}
                subtitle={`${formatQty(l.quantity)} ${unitShort(l.unit, lang)} × ${formatMoney(linePrice(l))}`} value={formatMoney(lineTotal(l))}
              />
            ))}
            <View style={{ paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm }}>
              <SumLine strong label={t("Итого", "Jami")} value={formatMoney(offlineOrderTotal(it))} />
            </View>
          </Group>
          <Group>
            {paymentMethod ? <FactRow icon="credit-card" label={t("Оплата", "To'lov")} value={paymentMethodLabel(paymentMethod)} /> : null}
            {it.sellerName ? <FactRow icon="user" label={t("Продажа засчитывается", "Sotuv hisobga olinadi")} value={it.sellerName} /> : null}
            {promisedDeliveryAt ? <FactRow icon="clock" label={t("Обещали привезти", "Yetkazish va'dasi")} value={formatPromise(promisedDeliveryAt, dayDate(today), lang)} /> : null}
            {notes ? <FactRow icon="message-square" label={t("Примечание", "Izoh")} value={notes} /> : null}
          </Group>
        </View>
      ) : null}
    </Sheet>
  );
}
