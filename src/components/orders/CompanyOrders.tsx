/**
 * Заказы всей фирмы — вкладка директора и оператора.
 *
 * Раньше здесь был список агента: только заказы, которые человек оформил сам,
 * — у директора всегда пустой. Теперь видно всё, а первым чипом стоит то, что
 * без офиса не сдвинется; подтвердить или отклонить можно не открывая заказ.
 *
 * Список приходит частями по сорок: заказов в базе тысячи.
 */
import React, { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { getCompanyOrders, getOrderCounts, type CompanyOrder } from "../../api";
import { useDebounce } from "../../hooks/useDebounce";
import { sendMyQueue, useMyQueue } from "../../hooks/useMyQueue";
import { usePullRefresh } from "../../hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../hooks/useRefreshOnFocus";
import { useScrollBar } from "../../hooks/useScrollBar";
import { useScrollTopOnChange } from "../../hooks/useScrollTopOnChange";
import { useScrollTopOnFocus } from "../../hooks/useScrollTopOnFocus";
import { useStickyHeads } from "../../hooks/useStickyHeads";
import { useT } from "../../i18n";
import { COMPANY_VIEWS, askFor, countOf, wholeDays, type CompanyView } from "../../lib/company-orders";
import { clock } from "../../lib/dates";
import { afterKeyboard } from "../../lib/keyboard";
import { rowsByDay, type DayRow } from "../../lib/order-days";
import { orderStatusLabel } from "../../lib/order-status";
import { orderTone } from "../../lib/order-tone";
import { dots } from "../../lib/text";
import { formatMoney } from "../../store/branding";
import { useOrderView } from "../../store/order-view";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { ActionFab } from "../kit/ActionFab";
import { EmptyNote } from "../kit/EmptyNote";
import { GroupedCell, Row, RowsSkeleton, StatePill } from "../kit/Group";
import { SearchField } from "../kit/SearchField";
import { FilterChips, type FilterChip } from "../kit/Segmented";
import { FAB_ROOM } from "../kit/sizes";
import { BarButton, TopBar } from "../kit/TopBar";
import { DayHead } from "./DayHead";
import { HoldCard } from "./HoldCard";
import { OrderQueue } from "./OrderQueue";

type ListRow = DayRow<CompanyOrder>;
const PAGE = 40;

export function CompanyOrders() {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const listRef = useRef<Animated.FlatList<ListRow>>(null);
  const { y, onScroll } = useScrollBar();
  const { view, agent, show } = useOrderView();
  const [searching, setSearching] = useState(false);
  const [typed, setTyped] = useState("");
  const search = useDebounce(typed.trim(), 300);

  const { data: counts } = useQuery({ queryKey: ["orderCounts"], queryFn: getOrderCounts, retry: false });
  const { data, isError, isPlaceholderData, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey: ["companyOrders", "list", view, agent?.id ?? 0, search],
    queryFn: ({ pageParam }) => getCompanyOrders({ ...askFor(view), page: pageParam, pageSize: PAGE, search: search || undefined, agentIds: agent ? [agent.id] : undefined }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (pages.length * PAGE < last.total ? pages.length + 1 : undefined),
    retry: false,
    // Пока набирают поиск — прежний список, а не мигание пустотой.
    placeholderData: keepPreviousData,
  });

  useScrollTopOnFocus(listRef);
  useScrollTopOnChange(listRef, [view, agent?.id, search]);
  useRefreshOnFocus([["companyOrders"], ["orderCounts"]]);
  const client = useQueryClient();
  const queue = useMyQueue();
  const { control } = usePullRefresh(async () => {
    if (queue.orders.length > 0) await sendMyQueue();
    await Promise.all([["companyOrders"], ["orderCounts"]].map(queryKey => client.refetchQueries({ queryKey, type: "active" })));
  });

  const narrowed = agent !== null || search !== "";
  const chips = useMemo<FilterChip<CompanyView>[]>(() => {
    const names: Record<CompanyView, { label: string; color?: string }> = {
      all: { label: t("Все", "Barchasi") },
      hold: { label: t("Ждут офиса", "Ofisni kutmoqda"), color: colors.status.danger },
      new: { label: t("Новые", "Yangi"), color: colors.status.info },
      work: { label: t("В обработке", "Jarayonda"), color: colors.status.warning },
      way: { label: t("В пути", "Yo'lda"), color: colors.status.info },
      money: { label: t("Ждут расчёта", "Hisob-kitob kutmoqda"), color: colors.status.warning },
      done: { label: t("Доставлены", "Yetkazilgan"), color: colors.status.success },
      off: { label: t("Отменены", "Bekor qilingan"), color: colors.status.danger },
    };
    return COMPANY_VIEWS
      // Числа — по всей фирме: рядом с поиском или заказами одного агента они бы врали.
      .map(key => ({ key, ...names[key], count: narrowed ? undefined : countOf(key, counts) }))
      // «Ждут офиса · 0» — лишний чип; но открытый отбор из-под ног не убираем.
      .filter(c => c.count !== 0 || c.key === view);
  }, [counts, colors, narrowed, t, view]);

  const rows = useMemo(() => {
    // Новый заказ сдвигает страницы, и один и тот же приезжает дважды.
    const seen = new Map(data?.pages.flatMap(p => p.data).map(o => [o.id, o]));
    return rowsByDay([...seen.values()], "all");
  }, [data]);
  const whole = useMemo(() => wholeDays(rows, hasNextPage), [rows, hasNextPage]);
  const sticky = useStickyHeads(rows, "day");

  const open = useCallback((id: number) => router.push({ pathname: "/order/[id]", params: { id: String(id) } }), [router]);
  const renderItem = useCallback(({ item }: { item: ListRow }) => {
    if (item.type === "day") return <DayHead at={item.at} count={whole.has(item.key) ? item.count : null} sum={view === "off" ? null : item.sum} />;
    return (
      <GroupedCell first={item.first} last={item.last}>
        {item.order.status === "pending" ? <HoldCard inDay order={item.order} /> : <OrderRow order={item.order} onOpen={open} />}
      </GroupedCell>
    );
  }, [open, view, whole]);

  const closeSearch = () => { setSearching(false); setTyped(""); };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={agent ? agent.name : t("Заказы", "Buyurtmalar")} y={y} onBack={agent ? () => show("all") : undefined}
        right={<BarButton icon={searching ? "x" : "search"} label={searching ? t("Закрыть поиск", "Qidiruvni yopish") : t("Поиск", "Qidiruv")} active={searching} onPress={() => (searching ? afterKeyboard(closeSearch) : setSearching(true))} testID="company-orders-search-open" />}>
        {searching ? <SearchField autoFocus value={typed} onChange={setTyped} placeholder={t("Номер, магазин, телефон", "Raqam, do'kon, telefon")} testID="company-orders-search" /> : null}
        <FilterChips testID="company-orders-filter" items={chips} value={view} onChange={key => show(key, agent)} />
      </TopBar>
      <Animated.FlatList
        ref={listRef} data={rows} keyExtractor={row => row.key} renderItem={renderItem}
        onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        {...sticky} initialNumToRender={14} maxToRenderPerBatch={12} windowSize={9}
        onEndReachedThreshold={0.6} onEndReached={() => { if (hasNextPage && !isFetchingNextPage) void fetchNextPage(); }}
        style={{ opacity: isPlaceholderData ? 0.5 : 1 }}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: FAB_ROOM }}
        ListHeaderComponent={<OrderQueue />}
        ListFooterComponent={isFetchingNextPage ? <ActivityIndicator color={colors.accent.primary} style={{ marginVertical: Spacing.lg }} /> : null}
        ListEmptyComponent={
          data ? <Nothing view={view} searched={search !== ""} />
          : isError ? <EmptyNote icon="wifi-off" tone="amber" title={t("Не удалось загрузить заказы", "Buyurtmalarni yuklab bo'lmadi")} text={t("Это сбой связи. Потяните вниз, чтобы обновить.", "Bu aloqa uzilishi. Yangilash uchun pastga torting.")} />
          : <View style={{ paddingTop: Spacing.sm }}><RowsSkeleton count={8} lead={0} /></View>
        }
      />
      <ActionFab y={y} label={t("Новый заказ", "Yangi buyurtma")} onPress={() => router.push("/order/new")} testID="orders-new" />
    </View>
  );
}

function Nothing({ view, searched }: { view: CompanyView; searched: boolean }) {
  const t = useT();
  if (searched) return <EmptyNote icon="search" title={t("Ничего не нашлось", "Hech narsa topilmadi")} text={t("Проверьте номер заказа или название магазина.", "Buyurtma raqami yoki do'kon nomini tekshiring.")} />;
  if (view === "hold") return <EmptyNote icon="check-circle" tone="green" title={t("Всё разобрано", "Hammasi hal qilingan")} text={t("Ни один заказ вас не ждёт.", "Sizni kutayotgan buyurtma yo'q.")} />;
  if (view === "money") return <EmptyNote icon="check-circle" tone="green" title={t("Все деньги приняты", "Barcha pullar qabul qilingan")} />;
  return <EmptyNote icon="clipboard" title={t("Заказов нет", "Buyurtma yo'q")} />;
}

const OrderRow = React.memo(function OrderRow({ order, onOpen }: { order: CompanyOrder; onOpen: (id: number) => void }) {
  return (
    <Row
      title={order.shopName ?? order.orderNumber} subtitle={dots(clock(order.createdAt), order.agentName ?? order.orderNumber)} value={formatMoney(order.total)}
      side={<StatePill label={orderStatusLabel(order.status)} tone={orderTone(order.status)} />} onPress={() => onOpen(order.id)}
    />
  );
});
