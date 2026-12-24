/**
 * Карточки рейса: взять, в пути и отмеченная.
 *
 * Обёрнуты в memo: суммы наличных лежат в состоянии экрана, и без этого каждая
 * набранная цифра перерисовывала все 30–60 карточек — на дешёвом телефоне цифры
 * появлялись в поле с задержкой.
 */
import React, { memo } from "react";
import { Alert, Text, TextInput, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { Delivery } from "../../api";
import { useT } from "../../i18n";
import { mapUrl } from "../../lib/courier-route";
import { deliveryStatusLabel } from "../../lib/order-status";
import { callPhone, openMap } from "../../lib/outside";
import { dueOf, paidOf, type Stop } from "../../lib/route";
import { sendNote } from "../../lib/unsent";
import { formatMoney } from "../../store/branding";
import { useOfflineStore, type DeliveryAction } from "../../store/offline";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { MiniButton } from "../kit/MiniButton";
import { Badge, Button, Card } from "../ui";

const CARD = { marginBottom: 12, padding: 16 } as const;

function StopHead({ order, badge }: { order: Delivery; badge: React.ReactNode }) {
  const colors = useThemeColors();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary }}>{order.orderNumber}</Text>
        <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.muted, marginTop: 2 }}>{order.shopName}</Text>
      </View>
      {badge}
    </View>
  );
}

/** Адрес и сколько взять: при предоплате на карточке стояла полная сумма, и курьер брал лишнее. */
function StopBody({ order }: { order: Delivery }) {
  const t = useT();
  const colors = useThemeColors();
  const paid = paidOf(order);
  const due = dueOf(order);
  return (
    <>
      {order.shopAddress ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 8 }}>
          <Feather name="map-pin" size={12} color={colors.text.muted} />
          <Text style={{ flex: 1, fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.text.muted }}>
            {order.shopAddress}{order.shopCity ? `, ${order.shopCity}` : ""}
          </Text>
        </View>
      ) : null}
      <View style={{ marginBottom: 12 }}>
        <Text testID={`stop-due-${order.id}`} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary }}>
          {paid === 0 ? formatMoney(order.total) : due > 0 ? t(`Взять ${formatMoney(due)}`, `Olish kerak: ${formatMoney(due)}`) : t("Оплачен — денег не брать", "To'langan — pul olinmaydi")}
        </Text>
        {paid > 0 && (
          <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.text.muted, marginTop: 2 }}>
            {t(`Всего ${formatMoney(order.total)}, оплачено раньше ${formatMoney(paid)}`, `Jami ${formatMoney(order.total)}, avval to'langan ${formatMoney(paid)}`)}
          </Text>
        )}
      </View>
    </>
  );
}

/** Доехать и позвонить. */
function StopWay({ order }: { order: Delivery }) {
  const t = useT();
  const url = mapUrl(order);
  const phone = order.shopPhone;
  if (!url && !phone) return null;
  return (
    <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
      {url && <Button variant="secondary" size="sm" icon="map-pin" onPress={() => openMap(url)} style={{ flex: 1 }}>{t("На карте", "Xaritada")}</Button>}
      {phone ? <Button variant="secondary" size="sm" icon="phone" onPress={() => callPhone(phone)} style={{ flex: 1 }}>{t("Позвонить", "Qo'ng'iroq")}</Button> : null}
    </View>
  );
}

export const ToTakeCard = memo(function ToTakeCard({ order, busy, onTakeOut }: { order: Delivery; busy: boolean; onTakeOut: (order: Delivery) => void }) {
  const t = useT();
  return (
    <Card style={CARD}>
      <StopHead order={order} badge={<Badge variant="info">{deliveryStatusLabel(order.deliveryStatus)}</Badge>} />
      <StopBody order={order} />
      <StopWay order={order} />
      <Button variant="primary" size="sm" icon="truck" onPress={() => onTakeOut(order)} loading={busy}>{t("Взять в доставку", "Yetkazishga olish")}</Button>
    </Card>
  );
});

export const OnWayCard = memo(function OnWayCard({ order, cash, busy, onCash, onDeliver, onOpen, onFail }: {
  order: Delivery;
  /** Набранная сумма — как есть, разбирает её экран. */
  cash: string;
  /** Какая отметка по этому заказу сейчас уходит. */
  busy: DeliveryAction["type"] | undefined;
  onCash: (orderId: number, value: string) => void;
  onDeliver: (order: Delivery, cash: string) => void;
  /** Полное оформление: частичная оплата, срок долга, возврат по позициям. */
  onOpen: (order: Delivery) => void;
  onFail: (order: Delivery) => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const label = t("Сумма наличных (необязательно)", "Naqd summa (ixtiyoriy)");
  return (
    <Card style={CARD}>
      <StopHead order={order} badge={<Badge variant="warning">{deliveryStatusLabel(order.deliveryStatus)}</Badge>} />
      <StopBody order={order} />
      <StopWay order={order} />
      <View style={{ borderTopWidth: 1, borderTopColor: colors.border.subtle, paddingTop: 12, gap: 8 }}>
        {dueOf(order) > 0 && (
          <View style={{ marginBottom: 4 }}>
            <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.text.muted, marginBottom: 6 }}>{label}</Text>
            {/* decimal-pad, а не numeric: на Android у numeric часто нет разделителя дробной части. */}
            <TextInput
              testID={`stop-cash-${order.id}`} accessibilityLabel={label}
              value={cash} onChangeText={value => onCash(order.id, value)}
              placeholder="0" placeholderTextColor={colors.text.muted} keyboardType="decimal-pad"
              style={{
                backgroundColor: colors.bg.secondary, borderRadius: Radii.md, paddingHorizontal: 12, paddingVertical: 10,
                fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.primary,
              }}
            />
          </View>
        )}
        <Button variant="success" icon="check-circle" onPress={() => onDeliver(order, cash)} loading={busy === "markDelivered"}>{t("Доставлено", "Yetkazildi")}</Button>
        <Button variant="secondary" icon="edit-3" onPress={() => onOpen(order)}>{t("Оформить подробно", "Batafsil rasmiylashtirish")}</Button>
        <Button variant="danger" icon="x-circle" onPress={() => onFail(order)} loading={busy === "markFailed"}>{t("Не доставлено", "Yetkazilmadi")}</Button>
      </View>
    </Card>
  );
});

/** Как названа отметка, пока сервер о ней не знает. */
function useMarkWord(type: DeliveryAction["type"]): string {
  const t = useT();
  if (type === "markOutForDelivery") return t("Выехал", "Yo'lga chiqdi");
  return type === "markFailed" ? t("Не доставлено", "Yetkazilmadi") : t("Доставлено", "Yetkazildi");
}

/**
 * Отмечено, но сервер ещё не знает или отказал.
 *
 * Обычных кнопок нет: вторая отметка по тому же заказу до отправки первой ушла
 * бы за ней следом. А исчезать карточке нельзя — курьер не знал бы, приняли его
 * отметку или потеряли.
 */
export const MarkedCard = memo(function MarkedCard({ stop: { order, mark } }: { stop: Stop }) {
  const t = useT();
  const colors = useThemeColors();
  const retry = useOfflineStore(s => s.retryDeliveryAction);
  const discard = useOfflineStore(s => s.discardDeliveryAction);
  const word = useMarkWord(mark.action.type);
  const note = sendNote(mark);
  const ink = note.refused ? colors.status.danger : colors.text.tertiary;
  const askDiscard = () => Alert.alert(
    t("Убрать отметку?", "Belgi olib tashlansinmi?"),
    t(`Заказ ${order.orderNumber} вернётся в список, отметку придётся поставить заново.`, `Buyurtma ${order.orderNumber} ro'yxatga qaytadi, belgini qaytadan qo'yish kerak bo'ladi.`),
    [
      { text: t("Отмена", "Bekor"), style: "cancel" },
      { text: t("Убрать", "Olib tashlash"), style: "destructive", onPress: () => { void discard(mark.id); } },
    ],
  );
  return (
    <Card style={{ ...CARD, opacity: note.refused ? 1 : 0.75 }}>
      <StopHead order={order} badge={<Badge variant={note.refused ? "danger" : "warning"}>{word}</Badge>} />
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 2 }}>
        <Feather name={note.refused ? "alert-circle" : "clock"} size={14} color={ink} style={{ marginTop: 2 }} />
        <Text style={{ flex: 1, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: ink }}>
          {note.refused ? t("Сервер отклонил: ", "Server rad etdi: ") + note.text : t("Записано на телефоне. ", "Telefonga yozildi. ") + note.text}
        </Text>
      </View>
      {note.droppable && (
        <View style={{ flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.sm }}>
          <MiniButton grow icon="refresh-cw" label={t("Повторить", "Qayta urinish")} onPress={() => { void retry(mark.id); }} />
          <MiniButton grow tone="quiet" icon="x" label={t("Убрать", "Olib tashlash")} onPress={askDiscard} />
        </View>
      )}
    </Card>
  );
});
