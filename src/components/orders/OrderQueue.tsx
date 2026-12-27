/**
 * Что ещё не ушло с телефона: заказы, оформленные без связи, и отметки доставки.
 *
 * Стоит первым в списке заказов: агент видит, КАКОЙ заказ застрял — магазин,
 * сумму, время и причину. Когда был один счётчик «1 заказ не отправлен», его
 * оформляли заново — и на сервере оказывалось два одинаковых.
 *
 * page — на странице «Не отправлено»: там одна кнопка на всё сразу, поэтому у
 * ждущих своих кнопок нет, а у разделов — обычные заголовки.
 */
import React, { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useRouter } from "expo-router";
import { useLang, useT } from "../../i18n";
import { sendMyQueue, useMyQueue } from "../../hooks/useMyQueue";
import { useToday } from "../../hooks/useToday";
import { confirmDiscard } from "../../lib/confirm-discard";
import { whenAt } from "../../lib/dates";
import { offlineOrderTotal } from "../../lib/order-money";
import { plural } from "../../lib/plural";
import { sendNote } from "../../lib/unsent";
import { formatMoney } from "../../store/branding";
import { deliveryActionTitle, useOfflineStore, type OfflineOrder } from "../../store/offline";
import { orderShopWait, useShopQueue } from "../../store/shop-queue";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { Group, IconTile, Row, SectionHead } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { QueuedOrderWindow } from "./QueuedOrderWindow";

export function OrderQueue({ page = false }: { page?: boolean }) {
  const { orders, actions } = useMyQueue();
  if (orders.length === 0 && actions.length === 0) return null;
  return (
    <View style={{ gap: Spacing.md, ...(page ? null : { paddingTop: Spacing.xs, paddingBottom: Spacing.sm }) }}>
      {orders.length > 0 ? <QueuedOrders orders={orders} page={page} /> : null}
      {actions.length > 0 ? <QueuedActions actions={actions} page={page} /> : null}
    </View>
  );
}

function QueueHead({ icon, title, busy, onSend }: { icon: "wifi-off" | "truck"; title: string; busy: boolean; onSend: () => void }) {
  const t = useT();
  const colors = useThemeColors();
  return (
    <Row
      lead={<IconTile icon={icon} tone="amber" />} title={title} onPress={busy ? undefined : onSend}
      note={{ text: busy ? t("Отправка...", "Yuborilmoqda...") : t("Нажмите для повторной отправки", "Qayta yuborish uchun bosing"), color: busy ? colors.text.secondary : colors.accent.primary, lines: 2 }}
      side={busy ? <ActivityIndicator size="small" color={colors.accent.primary} /> : undefined}
    />
  );
}

function QueuedOrders({ orders, page }: { orders: readonly OfflineOrder[]; page: boolean }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const colors = useThemeColors();
  const syncing = useOfflineStore(s => s.syncingOrders);
  const shops = useShopQueue(s => s.shops);
  const today = useToday();
  // Пока очередь магазинов не прочитана с диска, «магазина нет» не значит «пропал».
  const shopsLoaded = useShopQueue(s => s.loaded);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const n = orders.length;

  const again = async (id: string) => {
    setRetrying(id);
    try { await useOfflineStore.getState().retry(id); }
    finally { setRetrying(null); }
  };

  /** Почему заказ ещё здесь и что с ним можно сделать. */
  const about = (o: OfflineOrder) => {
    // Заказ на магазин, заведённый без связи, уходит только за ним.
    const wait = orderShopWait(o.input.shopId, shops, shopsLoaded);
    const note = sendNote(o);
    return {
      bad: note.refused || wait === "blocked",
      why: wait === "blocked" ? t("Новый магазин не принят — заказ не уйдёт", "Yangi do'kon qabul qilinmadi — buyurtma yuborilmaydi")
        : wait === "waiting" ? t("Ждёт отправки нового магазина", "Yangi do'kon yuborilishini kutmoqda")
        : note.text,
      // Без выхода строка висела бы вечно, а агент оформлял бы второй такой же.
      canDrop: wait === "blocked" || note.droppable,
      canRetry: page ? note.refused : o.status === "failed",
    };
  };
  /** Набранное не пропадает: тот же заказ открывается с товарами и причиной отказа. */
  const fix = (o: OfflineOrder) => {
    setOpen(null);
    router.push({ pathname: "/order/new", params: { fix: o.id } });
  };
  const opened = orders.find(o => o.id === open) ?? null;
  const it = opened ? about(opened) : null;

  const rows = (
    <Group>
      {page ? null : (
        <QueueHead icon="wifi-off" busy={syncing} onSend={() => { void sendMyQueue(); }}
          title={t(`${n} ${plural(n, "заказ не отправлен", "заказа не отправлены", "заказов не отправлены")}`, `${n} ta buyurtma yuborilmadi`)} />
      )}
      {orders.map(o => {
        const { why, bad, canDrop, canRetry } = about(o);
        const discard = () => confirmDiscard(o.shopName, () => { void useOfflineStore.getState().remove(o.id); });
        return (
          <Row
            key={o.id} testID={`queued-${o.id}`} onPress={() => setOpen(o.id)} accessibilityLabel={t(`${o.shopName}. Что в заказе`, `${o.shopName}. Buyurtmada nima bor`)} title={o.shopName} subtitle={whenAt(o.createdAt, lang, today)} value={formatMoney(offlineOrderTotal(o))}
            note={{ text: why, color: bad ? colors.status.dangerInk : colors.status.warningInk, lines: 5, wide: bad }}
            buttons={bad || canRetry || canDrop ? (
              <View style={{ flexDirection: "row", gap: Spacing.sm }}>
                {bad ? <MiniButton testID={`fix-${o.id}`} grow icon="edit-2" label={t("Исправить", "Tuzatish")} onPress={() => fix(o)} /> : null}
                {canRetry ? <MiniButton grow tone={bad ? "quiet" : "brand"} icon={bad ? undefined : "refresh-cw"} label={t("Повторить", "Takrorlash")} busy={retrying === o.id} onPress={() => { void again(o.id); }} /> : null}
                {/* Рядом с «Исправить» трём надписям тесно — у удаления остаётся значок. */}
                {canDrop && bad ? <MiniButton tone="quiet" icon="trash-2" style={{ width: 48 }} accessibilityLabel={t("Удалить из очереди", "Navbatdan o'chirish")} onPress={discard} /> : null}
                {canDrop && !bad ? <MiniButton grow tone="quiet" style={{ flexGrow: 1.5 }} label={t("Удалить из очереди", "Navbatdan o'chirish")} onPress={discard} /> : null}
              </View>
            ) : undefined}
          />
        );
      })}
    </Group>
  );
  const details = <QueuedOrderWindow order={opened} why={it?.why ?? ""} bad={it?.bad ?? false} onFix={fix} onClose={() => setOpen(null)} />;
  return page ? <View><SectionHead title={t("Заказы", "Buyurtmalar")} count={String(n)} />{rows}{details}</View> : <>{rows}{details}</>;
}

function QueuedActions({ actions, page }: { actions: ReturnType<typeof useMyQueue>["actions"]; page: boolean }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const today = useToday();
  const syncing = useOfflineStore(s => s.syncingActions);
  const n = actions.length;
  const rows = (
    <Group>
      {page ? null : (
        <QueueHead icon="truck" busy={syncing} onSend={() => { void sendMyQueue(); }}
          title={t(`${n} ${plural(n, "действие ожидает", "действия ожидают", "действий ожидают")} отправки`, `${n} ta amal yuborishni kutmoqda`)} />
      )}
      {actions.map(a => {
        const note = sendNote(a);
        const canRetry = page ? note.refused : a.status === "failed";
        return (
          <Row
            key={a.id} title={deliveryActionTitle(a)} titleLines={2} subtitle={whenAt(a.createdAt, lang, today)}
            note={{ text: note.text, color: note.refused ? colors.status.dangerInk : colors.status.warningInk, lines: 5, wide: note.refused }}
            below={canRetry || note.droppable ? (
              <View style={{ flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.sm }}>
                {canRetry ? <MiniButton grow icon="refresh-cw" label={t("Повторить", "Takrorlash")} onPress={() => { void useOfflineStore.getState().retryDeliveryAction(a.id); }} /> : null}
                {note.droppable ? <MiniButton grow tone="quiet" style={{ flexGrow: 1.5 }} label={t("Удалить из очереди", "Navbatdan o'chirish")} onPress={() => confirmDiscard(deliveryActionTitle(a), () => { void useOfflineStore.getState().discardDeliveryAction(a.id); })} /> : null}
              </View>
            ) : undefined}
          />
        );
      })}
    </Group>
  );
  return page ? <View><SectionHead title={t("Доставки", "Yetkazishlar")} count={String(n)} />{rows}</View> : rows;
}
