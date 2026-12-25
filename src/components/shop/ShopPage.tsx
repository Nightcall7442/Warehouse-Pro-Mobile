/** Карточка магазина: кто это, сколько должен, что с ним можно сделать и что он брал. */
import React, { useState } from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { uploadFile, uploadShopPhoto, type Shop } from "../../api";
import { useMyDebts } from "../../hooks/useMyDebts";
import { usePullRefresh } from "../../hooks/usePullRefresh";
import { useScrollBar } from "../../hooks/useScrollBar";
import { useShopLight } from "../../hooks/useShopLights";
import { useTodayPlans } from "../../hooks/useTodayPlans";
import { useT } from "../../i18n";
import { ask } from "../../lib/ask";
import { mapUrl } from "../../lib/courier-route";
import { clock } from "../../lib/dates";
import { errorText } from "../../lib/error-text";
import type { ShopDebt } from "../../lib/my-debts";
import { callPhone, openMap } from "../../lib/outside";
import { askPhoto } from "../../lib/pick-photo";
import { preparePhoto } from "../../lib/prepare-photo";
import { ORDER_FIGURES, SHOP_FIGURES } from "../../lib/stale-keys";
import { walksVisits } from "../../lib/tabs";
import { notify } from "../../store/toast";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { FadeInItem } from "../Animated";
import { ShopLightCard } from "../ShopLight";
import { StaleNote } from "../StaleNote";
import { CollectWindow } from "../debts/CollectWindow";
import { ActionTiles, type ActionTile } from "../kit/ActionTiles";
import { FactRow } from "../kit/FactRow";
import { Group, SectionHead } from "../kit/Group";
import { SCREEN_END } from "../kit/sizes";
import { BarButton, TopBar } from "../kit/TopBar";
import { DebtPlate } from "./DebtPlate";
import { ShopHead } from "./ShopHead";
import { ShopOrders } from "./ShopOrders";

export function ShopPage({ shop, role, staleAt, refetch, onEdit }: {
  shop: Shop; role: string | undefined; staleAt: number | null;
  refetch: () => Promise<unknown>;
  /** Нет — править нечего: в списке магазинов нет ни заметок, ни территории. */
  onEdit?: () => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { y, onScroll } = useScrollBar();
  const [nameEnd, setNameEnd] = useState(240);
  const agent = role === "agent";
  // Светофор — тем, кто решает, везти ли в долг; мерчандайзеру он ни к чему.
  const entry = useShopLight(shop.id, role !== "merchandiser");
  const { shops: debts, query: debtsQuery } = useMyDebts(agent);
  const { plans } = useTodayPlans({ enabled: walksVisits(role) });
  const [job, setJob] = useState<{ key: number; shop: ShopDebt } | null>(null);
  const [collecting, setCollecting] = useState(false);

  const { control } = usePullRefresh(async () => {
    await Promise.all([refetch(), ...[...ORDER_FIGURES, ["shopLight"], ["plans"]].map(queryKey => qc.refetchQueries({ queryKey, type: "active" }))]);
  });

  const photo = useMutation({
    // Снимок уменьшается перед отправкой: камера отдаёт полное разрешение, и
    // без этого кадр весит мегабайты.
    mutationFn: async (uri: string) => uploadShopPhoto(shop.id, await uploadFile((await preparePhoto(uri)).dataUrl, "shops")),
    onSuccess: () => {
      for (const queryKey of SHOP_FIGURES) void qc.invalidateQueries({ queryKey });
      notify.success(t("Фото обновлено", "Rasm yangilandi"));
    },
    // Окном, а не тостом: человек уже отошёл от витрины, и снимок пропал бы молча.
    onError: (e: Error, uri) => ask(t("Фото не загрузилось", "Rasm yuklanmadi"), errorText(e), [
      { text: t("Отмена", "Bekor"), style: "cancel" },
      { text: t("Повторить", "Qayta urinish"), onPress: () => photo.mutate(uri) },
    ]),
  });

  const debt = Number(shop.debt ?? 0);
  const mine = debts?.find(s => s.shopId === shop.id);
  const unpaid = mine?.orders.some(o => o.remaining > 0) ?? false;
  const collect = () => {
    if (mine && unpaid) { setJob(was => ({ key: (was?.key ?? 0) + 1, shop: mine })); setCollecting(true); return; }
    if (mine) notify.info(t("По вашим заказам всё взято — деньги ждут кассы", "Buyurtmalaringiz bo'yicha hammasi olingan — pul kassani kutmoqda"));
    else if (debts) notify.info(t("По вашим заказам долга нет — этот долг принимает офис", "Buyurtmalaringiz bo'yicha qarz yo'q — bu qarzni ofis qabul qiladi"));
    else if (debtsQuery.isError) notify.error(errorText(debtsQuery.error));
    else notify.info(t("Долги ещё загружаются", "Qarzlar hali yuklanmoqda"));
  };

  const visit = plans?.find(p => p.shopId === shop.id && p.status === "visited") ?? plans?.find(p => p.shopId === shop.id && p.status === "planned");
  const map = mapUrl({ shopGpsLat: shop.gpsLat, shopGpsLng: shop.gpsLng, shopAddress: shop.address, shopCity: shop.city });
  const onMap = Boolean(shop.gpsLat && shop.gpsLng);
  const notes = shop.notes?.trim();

  const actions: ActionTile[] = [];
  if (shop.status !== "inactive" && role !== "merchandiser") actions.push({ key: "order", main: true, icon: "plus", label: t("Заказ", "Buyurtma"), said: t("Новый заказ", "Yangi buyurtma"), testID: "shop-new-order", onPress: () => router.push({ pathname: "/order/new", params: { shopId: String(shop.id), shopName: shop.name } }) });
  if (agent && (debt > 0 || mine)) actions.push({ key: "pay", icon: "credit-card", label: t("Оплата", "To'lov"), said: t("Принять оплату", "To'lovni qabul qilish"), testID: "shop-collect-open", onPress: collect });
  if (shop.phone) actions.push({ key: "call", icon: "phone", label: t("Позвонить", "Qo'ng'iroq"), onPress: () => callPhone(shop.phone!) });
  if (map) actions.push({ key: "map", icon: "navigation", label: t("Маршрут", "Marshrut"), onPress: () => openMap(map) });

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={shop.name} y={y} revealAt={nameEnd} onBack={() => router.back()} right={onEdit ? <BarButton icon="edit-2" testID="shop-edit" label={t("Изменить", "Tahrirlash")} onPress={onEdit} /> : null} />
      <Animated.ScrollView testID="shop-page" onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: insets.bottom + SCREEN_END, gap: Spacing.lg }}>
        {staleAt ? <StaleNote at={staleAt} /> : null}
        <ShopHead shop={shop} visitedAt={visit?.status === "visited" ? clock(visit.visitedAt) : null} planned={visit?.status === "planned"} sending={photo.isPending}
          onPhoto={() => askPhoto(t("Фото магазина", "Do'kon rasmi"), uri => photo.mutate(uri))} onNameLayout={e => setNameEnd(Math.round(e.nativeEvent.layout.y + e.nativeEvent.layout.height))} />
        <DebtPlate debt={debt} light={entry?.light} mine={mine} onCollect={collect} />
        <ActionTiles items={actions} />
        {entry ? <FadeInItem><ShopLightCard light={entry.light} savedAt={entry.savedAt} /></FadeInItem> : null}
        {role === "merchandiser" ? null : <View><ShopOrders shopId={shop.id} role={role} /></View>}
        <View>
          <SectionHead title={t("О магазине", "Do'kon haqida")} />
          <Group>
            {shop.phone ? <FactRow icon="phone" label={t("Телефон", "Telefon")} value={shop.phone} onPress={() => callPhone(shop.phone!)} />
              : <FactRow icon="phone" label={t("Телефон", "Telefon")} value={t("не записан", "yozilmagan")} onPress={onEdit} />}
            <FactRow icon="map-pin" label={t("Место на карте", "Xaritadagi joyi")} value={onMap ? t("записано", "yozilgan") : t("не записано", "yozilmagan")} onPress={onMap && map ? () => openMap(map) : onEdit} />
            {shop.territoryName ? <FactRow icon="layers" label={t("Территория", "Hudud")} value={shop.territoryName} /> : null}
          </Group>
        </View>
        {notes ? (
          <View>
            <SectionHead title={t("Заметки", "Izoh")} />
            <Group><Text selectable style={{ padding: Spacing.lg, fontFamily: Typography.fontRegular, fontSize: Typography.size.md, lineHeight: 22, color: colors.text.primary }}>{notes}</Text></Group>
          </View>
        ) : null}
      </Animated.ScrollView>
      {job ? <CollectWindow key={job.key} visible={collecting} shop={job.shop} onClose={() => setCollecting(false)} /> : null}
    </View>
  );
}
