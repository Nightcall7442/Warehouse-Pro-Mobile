/** Карточка заказа: на сколько и где он, что с ним можно сделать, кому, что в нём и что о нём пишут. */
import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Order, OrderDetail } from "../../api";
import { useOrderActions } from "../../hooks/useOrderActions";
import { usePullRefresh } from "../../hooks/usePullRefresh";
import { useScrollBar } from "../../hooks/useScrollBar";
import { useLang, useT } from "../../i18n";
import { dateTime } from "../../lib/dates";
import { canEditOrder } from "../../lib/order-stage";
import { canMovePromise } from "../../lib/promised-delivery";
import { shopReach } from "../../lib/shop-reach";
import { isOffice } from "../../lib/tabs";
import { notify } from "../../store/toast";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { KeyboardSpace } from "../KeyboardSpace";
import { StaleNote } from "../StaleNote";
import { ActionTiles, type ActionTile } from "../kit/ActionTiles";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, RowsSkeleton, SectionHead } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { SCREEN_END } from "../kit/sizes";
import { BarButton, TopBar } from "../kit/TopBar";
import { HoldDecision } from "./HoldDecision";
import { OrderComments } from "./OrderComments";
import { OrderFacts } from "./OrderFacts";
import { OrderGoods } from "./OrderGoods";
import { OrderPlate } from "./OrderPlate";
import { OrderShop } from "./OrderShop";
import { OrderTroubles } from "./OrderTroubles";
import { PromisedDelivery } from "./PromisedDelivery";

export function OrderPage({ head, full, offline, staleAt, refetch, refresh, role, onEdit }: {
  /** Что известно сразу, ещё из списка. */
  head: Order;
  /** Заказ целиком; null — едет или не доехал. */
  full: OrderDetail | null;
  offline: boolean; staleAt: number | null;
  refetch: () => Promise<unknown>;
  /** Заказ изменился: перечитать и его, и списки со сводками. */
  refresh: () => void;
  role: string | undefined;
  onEdit: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { y, onScroll } = useScrollBar();
  const act = useOrderActions(head, refresh);
  const [moving, setMoving] = useState(false);
  const list = useRef<Animated.ScrollView>(null);

  const { control } = usePullRefresh(async () => {
    await Promise.all([refetch(), qc.refetchQueries({ queryKey: ["orderComments", head.id], type: "active" })]);
  });

  // Поле сообщения стоит в конце страницы, и на iPhone клавиатура его закрывала.
  const writing = useRef(false);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => { if (writing.current) list.current?.scrollToEnd({ animated: true }); });
    return () => shown.remove();
  }, []);

  const { status } = head;
  const office = isOffice(role);
  // Курьер заказ читает: менять, писать и повторять сервер ему не разрешает, и
  // кнопки отвечали бы отказом. Свою доставку он ведёт на вкладке «Доставки».
  const acts = role !== "courier";
  const decides = office && status === "pending";
  // Состав — пока заказ не ушёл к курьеру; заметки, скидка и удаление — только
  // офису. Кнопки стоят там, где действие пройдёт.
  const canEdit = canEditOrder(status);
  const canCancel = status === "new" || (office && status === "processing");
  const canDelete = office && (status === "new" || status === "processing" || status === "cancelled");
  const reach = shopReach(full?.shop);
  const edit = () => {
    if (full) onEdit();
    else if (offline) notify.error(t("Нет связи: состав заказа не загрузился", "Aloqa yo'q: buyurtma tarkibi yuklanmadi"));
    else notify.info(t("Заказ ещё загружается", "Buyurtma hali yuklanmoqda"));
  };

  const tiles: ActionTile[] = [];
  if (acts) {
    if (canEdit) tiles.push({ key: "edit", main: !decides, icon: "edit-2", label: t("Изменить", "O'zgartirish"), testID: "order-change", onPress: edit });
    if (full?.shop?.id ?? head.shopId) tiles.push({ key: "repeat", main: !canEdit, icon: "rotate-ccw", label: t("Повторить", "Takrorlash"), said: t("Повторить заказ", "Buyurtmani takrorlash"), testID: "order-repeat", busy: act.repeating, onPress: () => { void act.repeat(); } });
    if (canCancel) tiles.push({ key: "cancel", danger: true, icon: "x", label: t("Отменить", "Bekor qilish"), said: t("Отменить заказ", "Buyurtmani bekor qilish"), testID: "order-cancel", busy: act.cancelling, onPress: act.cancel });
  } else {
    if (reach.call) tiles.push({ key: "call", icon: "phone", label: t("Позвонить", "Qo'ng'iroq"), onPress: reach.call });
    if (reach.route) tiles.push({ key: "map", icon: "navigation", label: t("Маршрут", "Marshrut"), onPress: reach.route });
  }

  const promised = full?.promisedDeliveryAt ?? null;
  const movable = acts && canMovePromise(status);

  return (
    <KeyboardSpace style={{ backgroundColor: colors.bg.primary }}>
      <TopBar title={t(`Заказ ${head.orderNumber}`, `Buyurtma ${head.orderNumber}`)} subtitle={dateTime(head.createdAt, lang)} y={y} onBack={() => router.back()}
        right={<BarButton icon="share-2" testID="order-share" label={t("Поделиться", "Ulashish")} onPress={act.share} />} />
      <Animated.ScrollView ref={list} testID="order-page" onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: insets.bottom + SCREEN_END, gap: Spacing.lg }}>
        {staleAt ? <StaleNote at={staleAt} /> : null}
        <OrderPlate order={full ?? head} decides={decides} />
        {decides ? <HoldDecision order={head} /> : null}
        {full ? <OrderTroubles order={full} /> : null}
        <ActionTiles items={tiles} />
        <OrderShop order={full ?? head} acts={acts} call={acts ? reach.call : null} />
        {full ? <>
          {/* Сразу под магазином: карточку открывают по звонку «где мой товар» и ищут именно срок. */}
          {movable || promised ? (
            <PromisedDelivery value={promised} onChange={act.promise} status={status} deliveredAt={full.deliveredAt ?? null} editable={movable && moving} onOpen={movable && !moving ? () => setMoving(true) : undefined} disabled={act.promising} />
          ) : null}
          <View>
            <OrderGoods order={full} />
            {/* Отменённому это не говорят: курьера и возврата у него не было. */}
            {acts && !canEdit && status !== "cancelled" ? <Text style={{ paddingHorizontal: Spacing.xs, paddingTop: Spacing.sm, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.tertiary }}>{t("Состав менять нельзя: заказ у курьера или закрыт. Возврат оформляет офис.", "Tarkibni o'zgartirib bo'lmaydi: buyurtma kuryerda yoki yopilgan. Qaytarishni ofis rasmiylashtiradi.")}</Text> : null}
          </View>
          <OrderFacts order={full} />
        </> : (
          <View>
            <SectionHead title={t("Товары", "Tovarlar")} />
            {offline ? (
              <Group>
                <EmptyNote compact icon="wifi-off" tone="red" title={t("Состав не загрузился", "Tarkib yuklanmadi")} text={t("Нет связи с сервером. Заказ на месте — попробуйте ещё раз.", "Server bilan aloqa yo'q. Buyurtma joyida — yana urinib ko'ring.")} action={t("Повторить", "Qayta urinish")} onAction={() => { void refetch(); }} />
              </Group>
            ) : <RowsSkeleton lead={48} />}
          </View>
        )}
        {acts && full ? <OrderComments orderId={head.id} onWrite={on => { writing.current = on; }} /> : null}
        {canDelete ? (
          <View style={{ alignItems: "center" }}>
            <MiniButton testID="order-delete" tone="danger" height={44} icon="trash-2" busy={act.removing} label={t("Удалить заказ", "Buyurtmani o'chirish")} onPress={act.remove} style={{ backgroundColor: "transparent" }} />
          </View>
        ) : null}
      </Animated.ScrollView>
    </KeyboardSpace>
  );
}
