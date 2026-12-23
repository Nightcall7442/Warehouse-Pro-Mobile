/**
 * Заказы: лента по дням, отбор по состоянию, сверху — то, что ещё не ушло.
 *
 * Полоса с заголовком и отбором стоит, день прилипает к ней, пока листаешь его
 * заказы, — видно, за какой он день и на сколько. Раньше верх экрана занимали
 * три кольца («Всего» всегда было полным) и полоса без подписи, а на сами
 * заказы оставалась половина, и кнопок «новый заказ» было две.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isToday, isYesterday } from "date-fns";
import { useLang, useT } from "../../src/i18n";
import { getMyOrders, type Order } from "../../src/api";
import { clock, dayMonth, dayShort } from "../../src/lib/dates";
import { rowsByDay, inFilter, type DayRow, type OrderFilter } from "../../src/lib/order-days";
import { orderStatusLabel } from "../../src/lib/order-status";
import { orderTone } from "../../src/lib/order-tone";
import { plural } from "../../src/lib/plural";
import { useAuthStore } from "../../src/store/auth";
import { formatMoney } from "../../src/store/branding";
import { useOfflineStore } from "../../src/store/offline";
import { useThemeColors } from "../../src/store/theme";
import { Spacing, Typography } from "../../src/theme";
import { usePullRefresh } from "../../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useScrollTopOnChange } from "../../src/hooks/useScrollTopOnChange";
import { useScrollTopOnFocus } from "../../src/hooks/useScrollTopOnFocus";
import { ActionFab } from "../../src/components/kit/ActionFab";
import { FAB_ROOM } from "../../src/components/kit/sizes";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { GroupedCell, Row, RowsSkeleton, StatePill } from "../../src/components/kit/Group";
import { FilterChips, type FilterChip } from "../../src/components/kit/Segmented";
import { TopBar } from "../../src/components/kit/TopBar";
import { OrderQueue } from "../../src/components/orders/OrderQueue";
import { sendMyQueue, useMyQueue } from "../../src/hooks/useMyQueue";
import { useScrollBar } from "../../src/hooks/useScrollBar";

type ListRow = DayRow<Order>;

export default function OrdersScreen() {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const queryClient = useQueryClient();
  const role = useAuthStore(s => s.user?.role);
  const listRef = useRef<Animated.FlatList<ListRow>>(null);
  const { y, onScroll } = useScrollBar();
  const [picked, setPicked] = useState<OrderFilter>("all");
  const queue = useMyQueue();

  const { data: orders, isLoading, isError } = useQuery({
    queryKey: ["myOrders"],
    queryFn: getMyOrders,
    retry: false, staleTime: 2 * 60 * 1000,
    enabled: role === "agent" || role === "ceo" || role === "operator",
  });

  useScrollTopOnFocus(listRef);
  useRefreshOnFocus([["myOrders"]]);

  // Открыли вкладку, а в очереди что-то лежит — пробуем отправить сразу.
  useEffect(() => {
    const s = useOfflineStore.getState();
    if (!s.orders.some(o => !o.synced)) return;
    void s.syncAll().then(({ synced }: { synced: number }) => {
      if (synced > 0) void queryClient.invalidateQueries({ queryKey: ["myOrders"] });
    });
  }, [queryClient]);

  // Потянули вниз: сначала уходит своё, потом перечитывается список — уже с ним.
  const { control } = usePullRefresh(async () => {
    if (queue.orders.length > 0) await sendMyQueue();
    await queryClient.refetchQueries({ queryKey: ["myOrders"], type: "active" });
  });

  const chips = useMemo<FilterChip<OrderFilter>[]>(() => {
    const list = orders ?? [];
    const all: FilterChip<OrderFilter>[] = [
      { key: "all", label: t("Все", "Barchasi") },
      { key: "new", label: t("Новые", "Yangi"), color: colors.status.info },
      { key: "hold", label: t("Ждут офиса", "Ofisni kutmoqda"), color: colors.status.warning },
      { key: "work", label: t("В работе", "Jarayonda"), color: colors.status.warning },
      { key: "done", label: t("Доставлены", "Yetkazilgan"), color: colors.status.success },
      { key: "off", label: t("Отменены", "Bekor qilingan"), color: colors.status.danger },
    ];
    return all.map(c => ({ ...c, count: list.filter(o => inFilter(c.key, o.status)).length })).filter(c => c.key === "all" || c.count > 0);
  }, [orders, colors, t]);

  // Последний «новый» принят — чипа больше нет, а отбор остался бы на пустом списке.
  const filter = chips.some(c => c.key === picked) ? picked : "all";
  useScrollTopOnChange(listRef, [filter]);

  const rows = useMemo(() => rowsByDay(orders ?? [], filter), [orders, filter]);
  // Прилипает день; +1 — над списком стоит очередь (ListHeaderComponent).
  const sticky = useMemo(() => rows.flatMap((r, i) => (r.type === "day" ? [i + 1] : [])), [rows]);

  const open = useCallback((id: number) => router.push({ pathname: "/order/[id]", params: { id: String(id) } }), [router]);
  const renderItem = useCallback(({ item }: { item: ListRow }) => (
    item.type === "day" ? <DayHead row={item} money={filter !== "off"} /> : <OrderRow order={item.order} first={item.first} last={item.last} onOpen={open} />
  ), [filter, open]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Заказы", "Buyurtmalar")} y={y}>
        {chips.length > 1 ? <FilterChips testID="orders-filter" items={chips} value={filter} onChange={setPicked} /> : null}
      </TopBar>
      <Animated.FlatList
        ref={listRef} data={rows} keyExtractor={row => row.key} renderItem={renderItem}
        onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        stickyHeaderIndices={sticky} initialNumToRender={14} maxToRenderPerBatch={12} windowSize={9}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: FAB_ROOM }}
        ListHeaderComponent={<OrderQueue />}
        ListEmptyComponent={
          isLoading ? <View style={{ paddingTop: Spacing.sm }}><RowsSkeleton count={7} lead={0} /></View>
          // Сбой связи и пустой день — разные вещи: иначе агент решает, что ничего
          // не оформил, и заказывает заново, а первый заказ лежит на сервере.
          : isError ? <EmptyNote icon="wifi-off" tone="amber" title={t("Не удалось загрузить заказы", "Buyurtmalarni yuklab bo'lmadi")}
              text={t("Это сбой связи, а не пустой день. Потяните вниз, чтобы обновить.", "Bu aloqa uzilishi, bo'sh kun emas. Yangilash uchun pastga torting.")} />
          : queue.orders.length > 0 ? null
          : <EmptyNote icon="clipboard" title={t("Заказов пока нет", "Hozircha buyurtma yo'q")} text={t("Оформите первый — он появится здесь.", "Birinchisini rasmiylashtiring — u shu yerda ko'rinadi.")} />
        }
      />
      <ActionFab y={y} label={t("Новый заказ", "Yangi buyurtma")} onPress={() => router.push("/order/new")} testID="orders-new" />
    </View>
  );
}

function DayHead({ row, money }: { row: Extract<ListRow, { type: "day" }>; money: boolean }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const { at, count, sum } = row;
  const title = !at ? t("Без даты", "Sanasiz") : isToday(at) ? t("Сегодня", "Bugun") : isYesterday(at) ? t("Вчера", "Kecha") : `${dayMonth(at, lang)}, ${dayShort(at, lang)}`;
  const orders = t(`${count} ${plural(count, "заказ", "заказа", "заказов")}`, `${count} ta`);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 40, paddingHorizontal: Spacing.xs, paddingTop: Spacing.xs, backgroundColor: colors.bg.primary }}>
      <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary }}>{title}</Text>
      <Text numberOfLines={1} style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.secondary, fontVariant: ["tabular-nums"] }}>
        {money && sum > 0 ? `${orders} · ${formatMoney(sum)}` : orders}
      </Text>
    </View>
  );
}

const OrderRow = React.memo(function OrderRow({ order, first, last, onOpen }: { order: Order; first: boolean; last: boolean; onOpen: (id: number) => void }) {
  const t = useT();
  return (
    <GroupedCell first={first} last={last}>
      <Row
        title={order.shopName ?? order.orderNumber} subtitle={`${clock(order.createdAt)} · ${order.orderNumber}`} value={formatMoney(order.total)}
        side={<StatePill label={order.status === "pending" ? t("Ждёт офиса", "Ofisni kutmoqda") : orderStatusLabel(order.status)} tone={orderTone(order.status)} />}
        onPress={() => onOpen(order.id)}
      />
    </GroupedCell>
  );
});
