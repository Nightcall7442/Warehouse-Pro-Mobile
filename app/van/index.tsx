/**
 * Моя машина: сколько сдать вечером, что в кузове и что уже продано.
 *
 * Загрузку и вечерний расчёт проводит склад; водитель видит те же числа, что
 * оператор, — чтобы недостача не стала для него новостью.
 */
import React, { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getMyVans, getVanDay, getVanDebts, type VanDayLine, type VanDaySale } from "../../src/api";
import { BottomBar } from "../../src/components/kit/BottomBar";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { Group, IconTile, Row, RowsSkeleton } from "../../src/components/kit/Group";
import { MiniButton } from "../../src/components/kit/MiniButton";
import { Segmented } from "../../src/components/kit/Segmented";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { TopBar } from "../../src/components/kit/TopBar";
import { QueuedSales } from "../../src/components/QueuedSales";
import { StaleNote } from "../../src/components/StaleNote";
import { VanPlate } from "../../src/components/van/VanPlate";
import { VanGoodRow, VanSaleRow } from "../../src/components/van/VanRows";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useT } from "../../src/i18n";
import { errorText } from "../../src/lib/error-text";
import { formatMoney } from "../../src/store/branding";
import { useThemeColors } from "../../src/store/theme";
import { afterQueued, useMyQueuedSales } from "../../src/store/van-queue";
import { Spacing } from "../../src/theme";

const KEYS = [["van"]];

type Item = { key: string; line: VanDayLine; sale?: undefined } | { key: string; sale: VanDaySale; line?: undefined };

export default function VanScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const t = useT();
  const { y, onScroll } = useScrollBar();
  const { control } = usePullQueries(KEYS);
  useRefreshOnFocus(KEYS);
  const [view, setView] = useState<"goods" | "sales">("goods");

  const vans = useQuery({ queryKey: ["van", "list"], queryFn: getMyVans, retry: false });
  const van = vans.data?.[0] ?? null;
  const day = useQuery({ queryKey: ["van", "day", van?.id], queryFn: () => getVanDay(van!.id), enabled: !!van, retry: false, refetchOnMount: "always" });
  const debts = useQuery({ queryKey: ["van", "debts"], queryFn: getVanDebts, enabled: !!van, retry: false });
  const shortage = debts.data?.people[0]?.balance ?? 0;

  const queued = useMyQueuedSales(van?.id ?? 0);
  const unsentCash = queued.reduce((sum, s) => sum + (s.method === "cash" ? s.paid : 0), 0);
  // Проданное без связи из кузова уже ушло, хотя сервер о нём ещё не знает.
  const stock = useMemo(() => afterQueued(day.data?.lines ?? [], queued).filter(l => l.onHand > 0), [day.data, queued]);
  const sales = day.data?.sales;
  const items = useMemo((): Item[] => (view === "goods" ? stock.map(line => ({ key: `g-${line.productId}`, line })) : (sales ?? []).map(sale => ({ key: `s-${sale.id}`, sale }))), [view, stock, sales]);

  const open = useCallback((id: number) => router.push(`/order/${id}`), [router]);
  const last = items.length - 1;
  const renderItem = useCallback(({ item, index }: { item: Item; index: number }) => (
    item.sale ? <VanSaleRow sale={item.sale} first={index === 0} last={index === last} onOpen={open} /> : <VanGoodRow line={item.line} first={index === 0} last={index === last} />
  ), [last, open]);

  const again = () => { void vans.refetch(); if (van) void day.refetch(); };
  const failed = (vans.isError && !vans.data) || (day.isError && !day.data);
  const totals = day.data?.totals;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={van?.name ?? t("Моя машина", "Mening mashinam")} subtitle={van?.plate ?? undefined} y={y} onBack={() => router.back()} />
      <Animated.FlatList
        data={items} keyExtractor={item => item.key} renderItem={renderItem}
        onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false} initialNumToRender={10}
        style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: SCREEN_END }}
        ListHeaderComponent={
          <View style={{ paddingTop: Spacing.xs, paddingBottom: items.length > 0 ? Spacing.md : 0, gap: Spacing.lg }}>
            {(vans.isError || day.isError) && day.data ? <StaleNote at={day.dataUpdatedAt} /> : null}
            {totals && van ? <>
              <VanPlate totals={totals} unsentCash={unsentCash} />
              {shortage > 0 ? <Group><Row testID="van-debt" lead={<IconTile icon="alert-circle" tone="red" />} title={t("Ваш долг за недостачу", "Kamomad bo'yicha qarzingiz")} titleLines={3} value={formatMoney(shortage)} valueColor={colors.status.dangerInk} /></Group> : null}
              <QueuedSales vanId={van.id} />
              <Segmented testID="van-view" value={view} onChange={setView}
                items={[{ key: "goods", label: t(`В машине · ${stock.length}`, `Mashinada · ${stock.length}`) }, { key: "sales", label: t(`Продажи · ${totals.count}`, `Sotuvlar · ${totals.count}`) }]} />
            </> : null}
          </View>
        }
        ListEmptyComponent={
          failed ? <Group><EmptyNote icon="wifi-off" tone="amber" title={t("Не удалось загрузить машину", "Mashinani yuklab bo'lmadi")} text={errorText(vans.error ?? day.error)} action={t("Повторить", "Qayta urinish")} onAction={again} /></Group>
          : vans.data && !van ? <Group><EmptyNote icon="truck" title={t("Машина не назначена", "Mashina tayinlanmagan")} text={t("Водителя назначает директор.", "Haydovchini direktor tayinlaydi.")} /></Group>
          : !day.data ? <RowsSkeleton count={5} lead={48} />
          : view === "goods" ? <Group><EmptyNote compact icon="package" title={t("Машина пуста", "Mashina bo'sh")} text={t("Загрузку проводит склад.", "Yuklashni ombor o'tkazadi.")} /></Group>
          : <Group><EmptyNote compact icon="shopping-bag" title={t("Продаж ещё не было", "Hali sotuv bo'lmagan")} text={t("Здесь будут продажи с последнего расчёта.", "Bu yerda oxirgi hisob-kitobdan keyingi sotuvlar bo'ladi.")} /></Group>
        }
      />
      {van && day.data ? (
        <BottomBar>
          <MiniButton testID="van-sell" tone="solid" grow height={52} icon="shopping-bag" disabled={!stock.some(l => l.sellable > 0)} style={stock.some(l => l.sellable > 0) ? undefined : { opacity: 0.45 }}
            label={t("Продать с машины", "Mashinadan sotish")} onPress={() => router.push({ pathname: "/van/sell", params: { vanId: String(van.id) } })} />
        </BottomBar>
      ) : null}
    </View>
  );
}
