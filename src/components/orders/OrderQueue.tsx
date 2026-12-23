/**
 * Что ещё не ушло с телефона: заказы, оформленные без связи, и отметки доставки.
 *
 * Стоит первым в списке заказов: агент видит, КАКОЙ заказ застрял — магазин,
 * сумму, время и причину. Когда был один счётчик «1 заказ не отправлен», его
 * оформляли заново — и на сервере оказывалось два одинаковых.
 */
import React, { useState } from "react";
import { ActivityIndicator, Alert, View } from "react-native";
import { tt, useT } from "../../i18n";
import { sendMyQueue, useMyQueue } from "../../hooks/useMyQueue";
import { clock } from "../../lib/dates";
import { offlineOrderTotal } from "../../lib/order-money";
import { plural } from "../../lib/plural";
import { formatMoney } from "../../store/branding";
import { useOfflineStore, type OfflineOrder } from "../../store/offline";
import { orderShopWait, useShopQueue } from "../../store/shop-queue";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { Group, IconTile, Row } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";

/**
 * Убрать — значит выбросить сделанное: заказ, который приняли у прилавка.
 * Поэтому сначала вопрос, и прямо сказано, что на сервер ничего не уйдёт.
 */
function confirmDiscard(what: string, onConfirm: () => void) {
  Alert.alert(
    tt("Удалить из очереди?", "Navbatdan o'chirasizmi?"),
    tt(`${what} не будет отправлено на сервер. Отменить это действие нельзя.`, `${what} serverga yuborilmaydi. Bu amalni qaytarib bo'lmaydi.`),
    [
      { text: tt("Отмена", "Bekor"), style: "cancel" },
      { text: tt("Удалить", "O'chirish"), style: "destructive", onPress: onConfirm },
    ],
  );
}

export function OrderQueue() {
  const { orders, actions } = useMyQueue();
  if (orders.length === 0 && actions.length === 0) return null;
  return (
    <View style={{ gap: Spacing.md, paddingTop: Spacing.xs, paddingBottom: Spacing.sm }}>
      {orders.length > 0 ? <QueuedOrders orders={orders} /> : null}
      {actions.length > 0 ? <QueuedActions actions={actions} /> : null}
    </View>
  );
}

function QueueHead({ icon, title, busy, onSend }: { icon: "wifi-off" | "truck"; title: string; busy: boolean; onSend: () => void }) {
  const t = useT();
  const colors = useThemeColors();
  return (
    <Row
      lead={<IconTile icon={icon} tone="amber" />} title={title} onPress={busy ? undefined : onSend}
      note={{ text: busy ? t("Отправка...", "Yuborilmoqda...") : t("Нажмите для повторной отправки", "Qayta yuborish uchun bosing"), color: busy ? colors.text.secondary : colors.accent.primary }}
      side={busy ? <ActivityIndicator size="small" color={colors.accent.primary} /> : undefined}
    />
  );
}

function QueuedOrders({ orders }: { orders: readonly OfflineOrder[] }) {
  const t = useT();
  const colors = useThemeColors();
  const syncing = useOfflineStore(s => s.syncingOrders);
  const shops = useShopQueue(s => s.shops);
  // Пока очередь магазинов не прочитана с диска, «магазина нет» не значит «пропал».
  const shopsLoaded = useShopQueue(s => s.loaded);
  const [retrying, setRetrying] = useState<string | null>(null);
  const n = orders.length;

  const again = async (id: string) => {
    setRetrying(id);
    try { await useOfflineStore.getState().retry(id); }
    finally { setRetrying(null); }
  };

  return (
    <Group>
      <QueueHead icon="wifi-off" busy={syncing} onSend={() => { void sendMyQueue(); }}
        title={t(`${n} ${plural(n, "заказ не отправлен", "заказа не отправлены", "заказов не отправлены")}`, `${n} ta buyurtma yuborilmadi`)} />
      {orders.map(o => {
        // Заказ на магазин, заведённый без связи, уходит только за ним.
        const wait = orderShopWait(o.input.shopId, shops, shopsLoaded);
        const failed = o.status === "failed";
        const bad = failed || wait === "blocked";
        const why = wait === "blocked" ? t("Новый магазин не принят — заказ не уйдёт", "Yangi do'kon qabul qilinmadi — buyurtma yuborilmaydi")
          : wait === "waiting" ? t("Ждёт отправки нового магазина", "Yangi do'kon yuborilishini kutmoqda")
          : failed ? o.error || t("Сервер отклонил", "Server rad etdi")
          : t("Ожидает отправки", "Yuborish kutilmoqda");
        // Без выхода строка висела бы вечно, а агент оформлял бы второй такой же.
        const canDrop = wait === "blocked" || (failed && o.retryable === false);
        return (
          <Row
            key={o.id} title={o.shopName} subtitle={clock(o.createdAt)} value={formatMoney(offlineOrderTotal(o))}
            note={{ text: why, color: bad ? colors.status.dangerInk : colors.status.warningInk, lines: 3 }}
            below={failed || canDrop ? (
              <View style={{ flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.sm }}>
                {failed ? <MiniButton grow icon="refresh-cw" label={t("Повторить", "Qayta yuborish")} busy={retrying === o.id} onPress={() => { void again(o.id); }} /> : null}
                {canDrop ? <MiniButton grow tone="quiet" style={{ flexGrow: 1.5 }} label={t("Удалить из очереди", "Navbatdan o'chirish")} onPress={() => confirmDiscard(o.shopName, () => { void useOfflineStore.getState().remove(o.id); })} /> : null}
              </View>
            ) : undefined}
          />
        );
      })}
    </Group>
  );
}

function QueuedActions({ actions }: { actions: ReturnType<typeof useMyQueue>["actions"] }) {
  const t = useT();
  const colors = useThemeColors();
  const syncing = useOfflineStore(s => s.syncingActions);
  const n = actions.length;
  return (
    <Group>
      <QueueHead icon="truck" busy={syncing} onSend={() => { void useOfflineStore.getState().syncDeliveryActions(); }}
        title={t(`${n} ${plural(n, "действие ожидает", "действия ожидают", "действий ожидают")} отправки`, `${n} ta amal yuborishni kutmoqda`)} />
      {actions.filter(a => a.status === "failed").map(a => {
        const what = a.action.type === "markOutForDelivery" ? t("Выезд", "Yo'lga chiqdi")
          : a.action.type === "markDelivered" ? t("Доставлен", "Yetkazildi")
          : a.action.type === "completeDelivery" ? t("Доставка завершена", "Yetkazish yakunlandi")
          : t("Проблема", "Muammo");
        const orderId = a.action.type === "completeDelivery" ? a.action.input.orderId : a.action.orderId;
        return (
          <Row
            key={a.id} title={`${what} #${orderId}`} note={{ text: a.error || t("Сервер отклонил", "Server rad etdi"), color: colors.status.dangerInk, lines: 3 }}
            below={
              <View style={{ flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.sm }}>
                <MiniButton grow icon="refresh-cw" label={t("Повторить", "Qayta yuborish")} onPress={() => { void useOfflineStore.getState().retryDeliveryAction(a.id); }} />
                {a.retryable === false ? <MiniButton grow tone="quiet" style={{ flexGrow: 1.5 }} label={t("Удалить из очереди", "Navbatdan o'chirish")} onPress={() => confirmDiscard(t("это действие", "bu amal"), () => { void useOfflineStore.getState().discardDeliveryAction(a.id); })} /> : null}
              </View>
            }
          />
        );
      })}
    </Group>
  );
}
