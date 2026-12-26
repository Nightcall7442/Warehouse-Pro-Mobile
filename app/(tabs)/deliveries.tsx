/**
 * «Доставки»: рейс курьера.
 *
 * Что здесь отмечено, сперва ложится на телефон (hooks/useDeliveryMark), а сам
 * рейс открывается и без связи (hooks/useRoute). Развёрнута одна точка — та, к
 * которой едут; остальные строками, и весь день виден сразу.
 */
import React, { useCallback, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import type { Delivery } from "../../src/api";
import { FailReasonSheet } from "../../src/components/courier/FailReasonSheet";
import { MarkedCell } from "../../src/components/courier/MarkedCell";
import { MonthTotals } from "../../src/components/courier/MonthTotals";
import { RouteStrip } from "../../src/components/courier/RouteStrip";
import { StopCell, type StopHandlers } from "../../src/components/courier/StopCell";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { Group, RowsSkeleton, SectionHead } from "../../src/components/kit/Group";
import { MiniButton } from "../../src/components/kit/MiniButton";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { BarButton, TopBar } from "../../src/components/kit/TopBar";
import { StaleNote } from "../../src/components/StaleNote";
import { useDeliveryMark } from "../../src/hooks/useDeliveryMark";
import { useLocation } from "../../src/hooks/useLocation";
import { sendMyQueue, useMyQueue } from "../../src/hooks/useMyQueue";
import { usePullRefresh } from "../../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useRoute } from "../../src/hooks/useRoute";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useScrollTopOnFocus } from "../../src/hooks/useScrollTopOnFocus";
import { unlessMoved, useSteady } from "../../src/hooks/useSteady";
import { useT } from "../../src/i18n";
import { ask } from "../../src/lib/ask";
import { callPhone, openMap } from "../../src/lib/outside";
import { plural } from "../../src/lib/plural";
import { nearestFirst, routeRows, spotOf, type RouteItem, type RoutePart } from "../../src/lib/route-rows";
import { ROUTE_LIMIT } from "../../src/lib/shop-list";
import { kmBetween, routeLink } from "../../src/lib/way";
import { useThemeColors } from "../../src/store/theme";
import { notify } from "../../src/store/toast";
import { Spacing } from "../../src/theme";

const KEYS = [["myDeliveries"], ["courierKpi"]];

export default function DeliveriesScreen() {
  useRefreshOnFocus(KEYS);
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const qc = useQueryClient();
  const listRef = useRef<Animated.FlatList<RouteItem>>(null);
  const { y, onScroll } = useScrollBar();
  useScrollTopOnFocus(listRef);

  const route = useRoute();
  const { orders, marked, onWay, toTake, loading, failed, staleAt } = route;
  const { takeOut, takeAllOut, fail, busy } = useDeliveryMark();
  // Место здесь только подсказывает расстояние: само разрешение экран не спрашивает.
  const { location, refresh: findMe } = useLocation({ ask: false });
  const [picked, setPicked] = useState<number | null>(null);
  // «Сначала ближайшие»: порядок считается один раз, по нажатию, — иначе точки
  // менялись бы местами под пальцем, пока курьер едет.
  const [near, setNear] = useState<readonly number[] | null>(null);
  const [failFor, setFailFor] = useState<Delivery | null>(null);
  const [leaving, setLeaving] = useState(false);

  // Сначала уходит своё, потом перечитывается рейс — уже с ним.
  const { actions } = useMyQueue();
  const { control } = usePullRefresh(async () => {
    if (actions.length > 0) await sendMyQueue();
    await Promise.all(KEYS.map(queryKey => qc.refetchQueries({ queryKey, type: "active" })));
  });

  const rows = useMemo(() => routeRows({ marked, onWay, toTake }, picked, near), [marked, onWay, toTake, picked, near]);
  const points = useMemo(() => rows.flatMap(r => (r.type === "stop" && r.part === "way" && spotOf(r.order)) || []).slice(0, ROUTE_LIMIT), [rows]);

  const toggleNearest = async () => {
    if (near) { setNear(null); return; }
    const me = location ?? await findMe();
    if (!me) { notify.error(t("Не нашли, где вы. Включите геолокацию и попробуйте ещё раз.", "Qayerdaligingiz topilmadi. Geolokatsiyani yoqib, qayta urinib ko'ring.")); return; }
    const first = [...nearestFirst(onWay, me), ...nearestFirst(toTake, me)];
    if (first.length === 0) { notify.info(t("У магазинов рейса нет точек на карте", "Reysdagi do'konlarning xaritadagi nuqtasi yo'q")); return; }
    setNear(first);
    setPicked(null);
  };

  // Взяли точку — на её место встаёт следующая или «Доставлено» той же: второе касание их не нажимает.
  const still = useSteady(rows.map(r => r.key).join(), `${picked} ${near?.join()}`);
  const on = useMemo<StopHandlers>(() => {
    const meant = unlessMoved(still);
    return {
      expand: setPicked, way: openMap, call: callPhone, fail: meant(setFailFor),
      open: meant((order: Delivery) => router.push(`/order/${order.id}`)),
      take: meant((order: Delivery) => { void takeOut(order); }),
      hand: meant((order: Delivery, back?: boolean) => router.push({ pathname: "/order/deliver", params: back ? { id: String(order.id), back: "1" } : { id: String(order.id) } })),
    };
  }, [router, still, takeOut]);

  const askTakeAll = useCallback(() => {
    const n = toTake.length;
    ask(t("Выехал по всем?", "Hammasiga yo'lga chiqdingizmi?"), t(`${n} ${plural(n, "точка", "точки", "точек")} перейдут «в путь».`, `${n} ta nuqta «yo'lda»ga o'tadi.`), [
      { text: t("Отмена", "Bekor"), style: "cancel" },
      { text: t("Выехал", "Yo'lga chiqdim"), onPress: () => { setLeaving(true); void takeAllOut(toTake).finally(() => setLeaving(false)); } },
    ]);
  }, [t, takeAllOut, toTake]);

  const renderItem = useCallback(({ item }: { item: RouteItem }) => {
    if (item.type === "marked") return <MarkedCell item={item} />;
    if (item.type === "stop") {
      const at = spotOf(item.order);
      return <StopCell item={item} on={on} busy={busy.get(item.order.id)} km={location && at ? kmBetween(location, at) : null} quiet={toTake.length > 1} />;
    }
    return (
      <PartHead part={item.part} count={item.count} onRoute={item.part === "way" && points.length > 1 ? () => openMap(routeLink(points)) : undefined}
        takeAll={item.part === "take" && item.count > 1 ? <MiniButton grow height={50} icon="truck" tone={onWay.length > 0 ? "brand" : "solid"} busy={leaving} label={t(`Выехал по всем (${item.count})`, `Hammasiga yo'lga chiqdim (${item.count})`)} onPress={askTakeAll} testID="take-all" /> : undefined} />
    );
  }, [askTakeAll, busy, leaving, location, on, onWay.length, points, t, toTake.length]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar
        title={t("Доставки", "Yetkazishlar")} y={y}
        right={onWay.length + toTake.length > 1 ? <BarButton icon="navigation" active={near !== null} label={t("Сначала ближайшие", "Avval yaqinlari")} onPress={() => { void toggleNearest(); }} testID="route-nearest" /> : null}
      >
        {failed ? null : <RouteStrip route={route} loading={loading} />}
      </TopBar>
      <Animated.FlatList
        ref={listRef} data={rows} keyExtractor={row => row.key} renderItem={renderItem}
        onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        initialNumToRender={10} maxToRenderPerBatch={10} windowSize={9}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: SCREEN_END }}
        ListHeaderComponent={staleAt !== null ? <StaleNote at={staleAt} /> : null}
        // Итоги месяца — под рейсом: первая точка должна быть видна сразу.
        ListFooterComponent={<MonthTotals />}
        ListEmptyComponent={
          loading ? <View style={{ paddingTop: Spacing.lg }}><RowsSkeleton count={5} lead={36} /></View>
          // Не загрузилось — это не «доставок нет»: курьер, открывший приложение в
          // подвале склада, видел «Ожидают 0», решал, что рейса нет, и уезжал.
          : failed ? <Group style={{ marginTop: Spacing.lg }}><EmptyNote icon="wifi-off" tone="amber" title={t("Не удалось загрузить доставки", "Yetkazishlarni yuklab bo'lmadi")} text={t("Это сбой связи, а не пустой рейс. Потяните вниз, чтобы повторить.", "Bu aloqa uzilishi, reys bo'sh degani emas. Qayta urinish uchun pastga torting.")} /></Group>
          : <Group style={{ marginTop: Spacing.lg }}>{orders?.length
              ? <EmptyNote icon="check-circle" tone="green" title={t("Маршрут пройден", "Marshrut yakunlandi")} />
              : <EmptyNote icon="truck" title={t("Нет заказов на доставку", "Yetkaziladigan buyurtma yo'q")} text={t("Здесь появятся заказы, которые вам назначат", "Sizga tayinlangan buyurtmalar shu yerda chiqadi")} />}</Group>
        }
      />
      <FailReasonSheet order={failFor} onCancel={() => setFailFor(null)} onConfirm={(order, reason) => { setFailFor(null); void fail(order, reason); }} />
    </View>
  );
}

function PartHead({ part, count, onRoute, takeAll }: { part: RoutePart; count: number; onRoute?: () => void; takeAll?: React.ReactNode }) {
  const t = useT();
  const title = { marked: t("Ждут отправки", "Yuborishni kutmoqda"), way: t("В пути", "Yo'lda"), take: t("Ожидают", "Kutmoqda") }[part];
  return (
    <View>
      <SectionHead title={title} count={String(count)} action={onRoute ? t("Весь маршрут", "Butun marshrut") : undefined} onAction={onRoute} style={{ marginTop: Spacing.lg }} />
      {takeAll ? <View style={{ flexDirection: "row", marginBottom: Spacing.md }}>{takeAll}</View> : null}
    </View>
  );
}
