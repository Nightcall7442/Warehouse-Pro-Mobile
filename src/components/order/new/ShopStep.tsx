/** Шаг первый: чей заказ. Недавние и ближайшие — сверху: обычно выбирают магазин, у прилавка которого стоят. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getAvailableShops, type Shop } from "../../../api";
import { useFirstTry } from "../../../hooks/useFirstTry";
import { useLocation } from "../../../hooks/useLocation";
import { useOfflineCopy } from "../../../hooks/useOfflineCopy";
import { useScrollBar } from "../../../hooks/useScrollBar";
import { useScrollTopOnChange } from "../../../hooks/useScrollTopOnChange";
import { useT } from "../../../i18n";
import { distanceText, kmTo, shopAreas, shopRows, type ShopRowItem, type ShopView } from "../../../lib/shop-list";
import { dots } from "../../../lib/text";
import { errorText } from "../../../lib/error-text";
import { formatMoney } from "../../../store/branding";
import { isLocalShopId } from "../../../store/offline";
import { getRecentShopIds } from "../../../store/recentShops";
import { usePendingShops } from "../../../store/shop-queue";
import { useThemeColors } from "../../../store/theme";
import { Spacing, Typography, safeBottomPadding } from "../../../theme";
import { StaleNote } from "../../StaleNote";
import { CheckMark } from "../../kit/CheckMark";
import { EmptyNote } from "../../kit/EmptyNote";
import { GroupedCell, Row, RowsSkeleton } from "../../kit/Group";
import { SearchField } from "../../kit/SearchField";
import { FilterChips, type FilterChip } from "../../kit/Segmented";
import { ShopAvatar } from "../../kit/ShopAvatar";
import { BarButton, TopBar } from "../../kit/TopBar";

const NONE: Shop[] = [];

export function ShopStep({ picked, onPick, onBack }: { picked?: number; onPick: (shop: Shop) => void; onBack: () => void }) {
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const listRef = useRef<Animated.FlatList<ShopRowItem>>(null);
  const { y, onScroll } = useScrollBar();
  const [search, setSearch] = useState("");
  const [area, setArea] = useState<ShopView>("near");
  const [recent, setRecent] = useState<number[]>([]);
  useEffect(() => { void getRecentShopIds().then(setRecent); }, []);

  // Живой список, а без связи — отложенный: заказ оформляют и из подвала.
  const query = useQuery({ queryKey: ["availableShops"], queryFn: getAvailableShops });
  const { data: known, savedAt } = useOfflineCopy<Shop[]>("shops", query.data);
  const early = useFirstTry(query);
  // Заведённые на телефоне и ещё не ушедшие: заказ на новую точку оформляют у её же прилавка.
  const waiting = usePendingShops();

  /*
    Место берётся один раз и только пока список не трогали. Уточнённая точка
    приходит через пару секунд, и магазины менялись местами под пальцем — а
    здесь это заказ не тому магазину. Разрешение не спрашиваем: место лишь
    подсказывает порядок.
  */
  const { location } = useLocation({ ask: false });
  const [me, setMe] = useState(location);
  const [touched, setTouched] = useState(false);
  if (!me && location && !touched) setMe(location);

  const shops = known ?? NONE;
  const chips = useMemo<FilterChip<ShopView>[]>(() => {
    const areas = shopAreas(shops);
    return areas.length < 2 ? [] : [{ key: "near", label: t("Все", "Barchasi"), count: shops.length }, ...areas.map(a => ({ key: `area:${a.name}` as const, label: a.name, count: a.count }))];
  }, [shops, t]);
  const view = chips.some(c => c.key === area) ? area : "near";
  useScrollTopOnChange(listRef, [search, view]);

  const rows = useMemo(() => {
    if (search.trim()) return shopRows([...waiting, ...shops], view, search, me);
    const block = (title: string, list: Shop[]): ShopRowItem[] => (list.length === 0 ? [] : [
      { type: "head", key: `h-${title}`, title, count: list.length },
      ...list.map((shop, i) => ({ type: "shop" as const, key: `s-${shop.id}`, shop, km: kmTo(shop, me), first: i === 0, last: i === list.length - 1 })),
    ]);
    if (view !== "near") return shopRows(shops, view, "", me);
    const was = recent.flatMap(id => shops.find(s => s.id === id) ?? []);
    const seen = new Set(was.map(s => s.id));
    return [...block(t("Ждут отправки", "Yuborishni kutmoqda"), waiting), ...block(t("Недавние", "Yaqindagilar"), was), ...shopRows(shops.filter(s => !seen.has(s.id)), "near", "", me)];
  }, [shops, waiting, recent, view, search, me, t]);

  const renderItem = useCallback(({ item }: { item: ShopRowItem }) => (
    item.type === "head"
      ? <Head title={item.title} count={item.count} />
      : <Choice shop={item.shop} km={item.km} first={item.first} last={item.last} on={item.shop.id === picked} onPick={onPick} />
  ), [picked, onPick]);

  return (
    <>
      <TopBar title={t("Новый заказ", "Yangi buyurtma")} subtitle={t("Выберите магазин", "Do'konni tanlang")} y={y} onBack={onBack}
        right={<BarButton icon="plus" label={t("Новый магазин", "Yangi do'kon")} onPress={() => router.push("/shop/new")} />}>
        <SearchField testID="order-shop-search" value={search} onChange={setSearch} placeholder={t("Имя, адрес или телефон", "Nomi, manzili yoki telefoni")} />
        {chips.length > 0 && !search.trim() ? <FilterChips testID="order-shop-area" items={chips} value={view} home="near" onChange={setArea} /> : null}
      </TopBar>
      <Animated.FlatList
        ref={listRef} testID="shop-picker-list" data={rows} keyExtractor={row => row.key} renderItem={renderItem}
        onScroll={onScroll} scrollEventThrottle={16} onScrollBeginDrag={() => setTouched(true)} showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        initialNumToRender={12} maxToRenderPerBatch={12} windowSize={9}
        style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: safeBottomPadding(insets.bottom, Spacing.xl) }}
        ListHeaderComponent={savedAt && !early ? <StaleNote at={Date.parse(savedAt)} /> : null}
        ListEmptyComponent={
          search.trim() && known ? <EmptyNote icon="search" title={t("Ничего не найдено", "Hech narsa topilmadi")} text={t("Проверьте имя или наберите часть телефона", "Nomini tekshiring yoki telefonning bir qismini kiriting")} />
          : known ? <EmptyNote icon="shopping-bag" title={t("Магазинов пока нет", "Hozircha do'kon yo'q")} action={t("Добавить магазин", "Do'kon qo'shish")} onAction={() => router.push("/shop/new")} />
          : query.isError ? <EmptyNote icon="wifi-off" tone="red" title={t("Не удалось загрузить магазины", "Do'konlarni yuklab bo'lmadi")} text={errorText(query.error)} action={query.isFetching ? t("Загружаю…", "Yuklanmoqda…") : t("Повторить", "Qayta urinish")} onAction={() => { void query.refetch(); }} />
          : <View style={{ paddingTop: Spacing.xs }}><RowsSkeleton count={7} lead={44} /></View>
        }
      />
    </>
  );
}

function Head({ title, count }: { title: string; count: number }) {
  const colors = useThemeColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 42, paddingLeft: Spacing.xs }}>
      <Text accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1, fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary }}>{title}</Text>
      <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.base, color: colors.text.tertiary, fontVariant: ["tabular-nums"] }}>{count}</Text>
    </View>
  );
}

const Choice = React.memo(function Choice({ shop, km, first, last, on, onPick }: {
  shop: Shop; km: number | null; first: boolean; last: boolean; on: boolean; onPick: (shop: Shop) => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const debt = Number(shop.debt ?? 0);
  return (
    <GroupedCell first={first} last={last}>
      <Row
        testID={`order-shop-${shop.id}`} title={shop.name} onPress={() => onPick(shop)} lead={<ShopAvatar id={shop.id} name={shop.name} photo={shop.photoUrl} />}
        subtitle={dots(km === null ? null : distanceText(km), shop.address || shop.district || shop.city) || shop.ownerName}
        note={isLocalShopId(shop.id) ? { text: t("Новый · ждёт отправки", "Yangi · yuborishni kutmoqda"), color: colors.status.warningInk }
          : debt > 0 ? { text: t(`Долг ${formatMoney(debt)}`, `Qarz ${formatMoney(debt)}`), color: colors.status.dangerInk } : undefined}
        side={on ? <CheckMark on /> : undefined} chevron={!on}
      />
    </GroupedCell>
  );
});
