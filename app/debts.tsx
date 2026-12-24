/**
 * «Мои долги»: к кому из своих магазинов ехать за деньгами.
 *
 * По магазинам, от самых старых: в точке говорят о магазине целиком, а чем
 * дольше долг висит, тем хуже он собирается. Платят по накладным — они под
 * магазином, и приём денег тут же.
 */
import React, { useCallback, useMemo, useRef, useState } from "react";
import { View, type FlatList } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CollectWindow } from "../src/components/debts/CollectWindow";
import { DebtShopCard } from "../src/components/debts/DebtShopCard";
import { DebtsHead } from "../src/components/debts/DebtsHead";
import { QueuedPayments } from "../src/components/debts/QueuedPayments";
import { EmptyNote } from "../src/components/kit/EmptyNote";
import { Group, GroupedCell, Row, RowsSkeleton, SectionHead } from "../src/components/kit/Group";
import { SearchField } from "../src/components/kit/SearchField";
import { ShopAvatar } from "../src/components/kit/ShopAvatar";
import { SCREEN_END } from "../src/components/kit/sizes";
import { TopBar } from "../src/components/kit/TopBar";
import { StaleNote } from "../src/components/StaleNote";
import { useMyDebts } from "../src/hooks/useMyDebts";
import { usePullQueries } from "../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../src/hooks/useRefreshOnFocus";
import { useScrollBar } from "../src/hooks/useScrollBar";
import { useScrollTopOnChange } from "../src/hooks/useScrollTopOnChange";
import { useT } from "../src/i18n";
import { errorText } from "../src/lib/error-text";
import { debtTotals, findDebts, type ShopDebt } from "../src/lib/my-debts";
import { formatMoney } from "../src/store/branding";
import { useThemeColors } from "../src/store/theme";
import { Spacing } from "../src/theme";

const KEYS = [["myDebts"]];

type Item = { type: "shop"; key: string; shop: ShopDebt } | { type: "head"; key: string; count: number } | { type: "taken"; key: string; shop: ShopDebt; first: boolean; last: boolean };

export default function DebtsScreen() {
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const listRef = useRef<FlatList<Item>>(null);
  const { y, onScroll } = useScrollBar();
  const [search, setSearch] = useState("");
  const [collect, setCollect] = useState<{ key: number; shop: ShopDebt } | null>(null);
  const [collecting, setCollecting] = useState(false);
  const opening = useRef(0);
  const { query, shops, staleAt } = useMyDebts();
  const { control } = usePullQueries(KEYS);
  useRefreshOnFocus(KEYS);
  useScrollTopOnChange(listRef, [search]);

  const found = useMemo(() => (shops ? findDebts(shops, search) : []), [shops, search]);
  const totals = useMemo(() => debtTotals(found), [found]);
  const items = useMemo((): Item[] => {
    const owe = found.filter(s => s.remaining > 0), taken = found.filter(s => s.remaining <= 0);
    return [
      ...owe.map((shop): Item => ({ type: "shop", key: `s-${shop.shopId}`, shop })),
      ...(taken.length > 0 ? [{ type: "head", key: "taken", count: taken.length } as const] : []),
      ...taken.map((shop, i): Item => ({ type: "taken", key: `t-${shop.shopId}`, shop, first: i === 0, last: i === taken.length - 1 })),
    ];
  }, [found]);

  const open = useCallback((shop: ShopDebt) => { setCollect({ key: ++opening.current, shop }); setCollecting(true); }, []);
  const renderItem = useCallback(({ item }: { item: Item }) => {
    if (item.type === "shop") return <View style={{ paddingBottom: Spacing.md }}><DebtShopCard shop={item.shop} onCollect={open} /></View>;
    if (item.type === "head") return <SectionHead title={t("Деньги уже взяты", "Pul olib bo'lingan")} count={String(item.count)} style={{ marginTop: Spacing.sm }} />;
    return (
      <GroupedCell first={item.first} last={item.last}>
        <Row lead={<ShopAvatar id={item.shop.shopId} name={item.shop.name} />} title={item.shop.name} titleLines={2} subtitle={t("ждёт кассы", "kassani kutmoqda")} value={formatMoney(item.shop.inHand)}
          onPress={() => router.push(`/shop/${item.shop.shopId}`)} />
      </GroupedCell>
    );
  }, [open, router, t]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Мои долги", "Mening qarzlarim")} y={y} onBack={() => router.back()}>
        <SearchField testID="debts-search" value={search} onChange={setSearch} placeholder={t("Магазин или номер заказа", "Do'kon yoki buyurtma raqami")} />
      </TopBar>
      <Animated.FlatList
        ref={listRef} data={items} keyExtractor={item => item.key} renderItem={renderItem}
        onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false} initialNumToRender={8}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: insets.bottom + SCREEN_END }}
        ListHeaderComponent={
          <View style={{ paddingTop: Spacing.xs, paddingBottom: Spacing.lg, gap: Spacing.lg }}>
            {staleAt ? <StaleNote at={staleAt} /> : null}
            <QueuedPayments title={t("Не отправлено", "Yuborilmagan")} />
            {!shops ? (
              query.isError
                ? <Group><EmptyNote compact icon="wifi-off" tone="amber" title={t("Не удалось загрузить долги", "Qarzlar yuklanmadi")} text={errorText(query.error)} action={t("Повторить", "Qayta urinish")} onAction={() => { void query.refetch(); }} /></Group>
                : <RowsSkeleton count={6} lead={44} />
            ) : found.length === 0 ? (
              search.trim()
                ? <EmptyNote icon="search" title={t("Ничего не нашлось", "Hech narsa topilmadi")} text={t("Попробуйте другое название или номер.", "Boshqa nom yoki raqam bilan urinib ko'ring.")} />
                : <EmptyNote icon="check-circle" tone="green" title={t("Долгов нет", "Qarz yo'q")} text={t("По вашим заказам всё оплачено.", "Buyurtmalaringiz bo'yicha hammasi to'langan.")} />
            ) : <DebtsHead totals={totals} />}
          </View>
        }
      />
      {collect ? <CollectWindow key={collect.key} visible={collecting} shop={collect.shop} onClose={() => setCollecting(false)} /> : null}
    </View>
  );
}
