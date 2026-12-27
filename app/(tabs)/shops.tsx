/**
 * Магазины: рядом со мной, все по районам или один район — чипом, без
 * отдельных экранов внутри вкладки.
 *
 * Раньше магазин был карточкой на пятую часть экрана, район — отдельным видом
 * со своей стрелкой, а экран «Ближайшие» лежал в приложении без двери. Теперь
 * строки в одном списке, район — чип, маршрут по ближайшим — шторка.
 */
import React, { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useFocusEffect, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getAvailableShops, getMyShops, getMyWorkZones, type Shop } from "../../src/api";
import { useHeldWhileScrolled } from "../../src/hooks/useHeldWhileScrolled";
import { useLocation } from "../../src/hooks/useLocation";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useScrollTopOnChange } from "../../src/hooks/useScrollTopOnChange";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useScrollTopOnFocus } from "../../src/hooks/useScrollTopOnFocus";
import { unlessMoved, useSteady } from "../../src/hooks/useSteady";
import { useStickyHeads } from "../../src/hooks/useStickyHeads";
import { useShopLights } from "../../src/hooks/useShopLights";
import { useT } from "../../src/i18n";
import { shopAreas, shopRows, type ShopRowItem, type ShopView } from "../../src/lib/shop-list";
import { isOversight } from "../../src/lib/tabs";
import { useAuthStore } from "../../src/store/auth";
import { useMyPendingShops } from "../../src/store/shop-queue";
import { useThemeColors } from "../../src/store/theme";
import { Spacing, Typography } from "../../src/theme";
import { PendingShops } from "../../src/components/PendingShops";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { RowsSkeleton } from "../../src/components/kit/Group";
import { MiniButton } from "../../src/components/kit/MiniButton";
import { SearchField } from "../../src/components/kit/SearchField";
import { FilterChips, type FilterChip } from "../../src/components/kit/Segmented";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { BarButton, TopBar } from "../../src/components/kit/TopBar";
import { ShopRow } from "../../src/components/shops/ShopRow";
import { RouteSheet, WorkZonesSheet } from "../../src/components/shops/ShopSheets";

/** Старше — место и список перечитываются: агент за утро уехал в другой район. */
const FRESH_MS = 2 * 60 * 1000;
const KEYS = [["shops"], ["availableShops"], ["shopLights"], ["myWorkZones"]];

export default function ShopsScreen() {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const role = useAuthStore(s => s.user?.role);
  const me = useAuthStore(s => s.user?.id);
  const isAgent = role === "agent";
  const listRef = useRef<Animated.FlatList<ShopRowItem>>(null);
  const { y, onScroll } = useScrollBar();
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<ShopView>("near");
  const [sheet, setSheet] = useState<"zones" | "route" | null>(null);
  const { location, error: whyNoPlace, denied, off, loading: looking, refresh: findMe, refreshIfOlder } = useLocation();
  useFocusEffect(useCallback(() => { void refreshIfOlder(FRESH_MS); }, [refreshIfOlder]));

  const { data: workZones } = useQuery({ queryKey: ["myWorkZones"], queryFn: getMyWorkZones, enabled: isAgent });
  const { data: shops, isLoading, isError, refetch } = useQuery({
    queryKey: ["shops"],
    // Начальникам — все действующие магазины. Ручка «для супервайзера» отдаёт
    // те же строки, но оператору отвечает отказом: вкладка у него была пустой.
    queryFn: isOversight(role) ? getAvailableShops : getMyShops,
    staleTime: 5 * 60 * 1000,
    enabled: isAgent || role === "merchandiser" || isOversight(role),
  });
  // Агенту ещё не дали ни одного магазина — показываем все действующие.
  const { data: availableShops } = useQuery({ queryKey: ["availableShops"], queryFn: getAvailableShops, enabled: isAgent && !isLoading && (shops ?? []).length === 0 });
  const all = useMemo(() => ((shops ?? []).length > 0 ? shops! : availableShops ?? shops ?? []), [shops, availableShops]);

  // Светофоры всех строк — одним запросом на список (shop.lights), только агенту.
  // Запрос вмещает пятьсот: свои магазины — вперёд, чужим сервер света не даёт.
  const lights = useShopLights(useMemo(() => [...all.filter(s => s.agentId === me), ...all.filter(s => s.agentId !== me)].map(s => s.id), [all, me]), isAgent);

  const areas = useMemo(() => shopAreas(all), [all]);
  const chips = useMemo<FilterChip<ShopView>[]>(() => [
    { key: "near", label: t("Рядом", "Yaqinda"), icon: "navigation" },
    { key: "all", label: t("Все", "Barchasi"), count: all.length },
    // Один район на всех — делить нечего.
    ...(areas.length > 1 ? areas.map(a => ({ key: `area:${a.name}` as const, label: a.name, count: a.count })) : []),
  ], [all.length, areas, t]);
  const view = chips.some(c => c.key === picked) ? picked : "near";
  useScrollTopOnFocus(listRef);
  useScrollTopOnChange(listRef, [search, view]);

  // Место нашлось, а список уже листают — по близости он встанет, когда вернутся наверх.
  const here = useHeldWhileScrolled(y, location, `${view} ${search}`);
  const rows = useMemo(() => shopRows(all, view, search, here), [all, view, search, here]);
  const sticky = useStickyHeads(rows, "head");
  const { control } = usePullQueries(KEYS);
  useRefreshOnFocus(KEYS, FRESH_MS);

  const open = useCallback((s: Shop) => router.push({ pathname: "/shop/[id]", params: { id: String(s.id) } }), [router]);
  const order = useCallback((s: Shop) => router.push({ pathname: "/order/new", params: { shopId: String(s.id), shopName: s.name ?? "" } }), [router]);
  // Нашлось место — строки встают по близости; ушёл заведённый без связи — всё ниже поднялось.
  const unsent = useMyPendingShops().length;
  const still = useSteady(rows.length ? [unsent, ...rows.map(r => r.key)].join() : "", `${view} ${search}`);
  const openStill = useMemo(() => unlessMoved(still)(open), [still, open]);
  const orderStill = useMemo(() => unlessMoved(still)(order), [still, order]);
  // Мерчандайзер смотрит полки и заказов не оформляет.
  const onOrder = role === "merchandiser" ? undefined : orderStill;
  const renderItem = useCallback(({ item }: { item: ShopRowItem }) => (
    item.type === "head"
      ? <AreaHead title={item.title} count={item.count} onRoute={item.route ? () => setSheet("route") : undefined} />
      : <ShopRow shop={item.shop} km={item.km} light={lights.get(item.shop.id)?.light} first={item.first} last={item.last} onOpen={openStill} onOrder={onOrder} />
  ), [lights, openStill, onOrder]);

  const pickView = (next: ShopView) => {
    setPicked(next);
    if (next === "near" && !location) void findMe();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Магазины", "Do'konlar")} y={y} right={
        <>
          {isAgent && (workZones ?? []).length > 0 ? <BarButton icon="map" label={t("Мои рабочие зоны", "Mening ish hududlarim")} onPress={() => setSheet("zones")} /> : null}
          <BarButton icon="plus" label={t("Новый магазин", "Yangi do'kon")} onPress={() => router.push("/shop/new")} />
        </>
      }>
        <SearchField value={search} onChange={setSearch} placeholder={t("Имя, адрес или телефон", "Nomi, manzili yoki telefoni")} testID="shops-search" />
        {all.length > 0 && !search.trim() ? <FilterChips testID="shops-view" items={chips} value={view} onChange={pickView} /> : null}
      </TopBar>
      <Animated.FlatList
        ref={listRef} data={rows} testID="shops-list" keyExtractor={row => row.key} renderItem={renderItem}
        onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        {...sticky} initialNumToRender={12} maxToRenderPerBatch={12} windowSize={9}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: SCREEN_END }}
        ListHeaderComponent={
          <>
            {/* Заведённые без связи — наверху, пока не ушли: с них и заказ, и «Повторить». */}
            <PendingShops />
            {view === "near" && !here && (location || looking || whyNoPlace) && all.length > 0 && !search.trim() ? <NoPlace why={location || looking ? null : whyNoPlace} action={denied ? t("Разрешить", "Ruxsat berish") : off ? t("Включить", "Yoqish") : t("Ещё раз", "Qayta")} onAgain={() => { void findMe(); }} /> : null}
          </>
        }
        ListEmptyComponent={
          isLoading ? <View style={{ paddingTop: Spacing.xs }}><RowsSkeleton count={7} lead={44} /></View>
          : isError ? <EmptyNote icon="wifi-off" tone="amber" title={t("Не удалось загрузить магазины", "Do'konlarni yuklab bo'lmadi")} text={t("Это сбой связи, магазины на месте.", "Bu aloqa uzilishi, do'konlar joyida.")} action={t("Повторить", "Qayta urinish")} onAction={() => { void refetch(); }} />
          : search.trim() ? <EmptyNote icon="search" title={t("Ничего не нашлось", "Hech narsa topilmadi")} text={t("Проверьте имя или наберите часть телефона.", "Nomini tekshiring yoki telefon raqamining bir qismini yozing.")} />
          : <EmptyNote icon="shopping-bag" title={t("Магазинов пока нет", "Hozircha do'kon yo'q")} action={t("Добавить магазин", "Do'kon qo'shish")} onAction={() => router.push("/shop/new")} />
        }
      />
      <WorkZonesSheet visible={sheet === "zones"} zones={workZones ?? []} onClose={() => setSheet(null)} />
      <RouteSheet visible={sheet === "route"} shops={all} me={location} onClose={() => setSheet(null)} onOpen={open} />
    </View>
  );
}

function AreaHead({ title, count, onRoute }: { title: string; count: number; onRoute?: () => void }) {
  const t = useT();
  const colors = useThemeColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 42, paddingLeft: Spacing.xs, backgroundColor: colors.bg.primary }}>
      <Text accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1, fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary }}>{title}</Text>
      <Text style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, color: colors.text.tertiary, fontVariant: ["tabular-nums"] }}>{count}</Text>
      {onRoute ? <MiniButton icon="navigation" label={t("Маршрут", "Marshrut")} height={32} onPress={onRoute} testID="shops-route" /> : null}
    </View>
  );
}

/** Места нет — список всё равно стоит, по районам; а почему не «рядом» — сказано. why: null — ещё ищем. */
function NoPlace({ why, action, onAgain }: { why: string | null; action: string; onAgain: () => void }) {
  const t = useT();
  const colors = useThemeColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md, minHeight: 60, paddingVertical: 10, paddingHorizontal: Spacing.lg, marginTop: Spacing.xs, borderRadius: 16, borderCurve: "continuous", backgroundColor: why ? colors.status.warningDim : colors.bg.card }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, lineHeight: 19, color: colors.text.primary }}>{why ?? t("Ищем, где вы", "Joylashuv aniqlanmoqda")}</Text>
        <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{t("Пока показываем по районам", "Hozircha hududlar bo'yicha")}</Text>
      </View>
      {why ? <MiniButton label={action} onPress={onAgain} /> : <ActivityIndicator size="small" color={colors.accent.primary} />}
    </View>
  );
}
