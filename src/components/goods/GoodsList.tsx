/** Товары плиткой или строками — один список на каталог и на новый заказ. */
import React, { useCallback, type RefObject } from "react";
import type { FlatList } from "react-native";
import { View } from "react-native";
import Animated, { type AnimatedScrollViewProps, type SharedValue } from "react-native-reanimated";
import type { Product } from "../../api";
import { useContentWidth } from "../../hooks/useContentWidth";
import { useSteady } from "../../hooks/useSteady";
import { useGoodsView } from "../../store/goods-view";
import { Radii, Spacing } from "../../theme";
import { ShimmerSkeleton } from "../Animated";
import { GroupedCell, RowsSkeleton } from "../kit/Group";
import { GoodRow } from "./GoodRow";
import { GoodTile, type GoodProps } from "./GoodTile";
import { KeepInSight, useKeepInSight } from "./keep-in-sight";

const GAP = 12;

/** Две плитки в ряд; на планшете и развёрнутом складном — три. */
function useTiles() {
  const width = useContentWidth();
  const columns = width >= 560 ? 3 : 2;
  return { columns, width: Math.floor((width - Spacing.lg * 2 - GAP * (columns - 1)) / columns) };
}

export function GoodsList({ rows, asked, above = "+", values, lastTime, ref, y, onScroll, refreshControl, header, empty, room, tag, onOpen, onBump, onType }: Pick<GoodProps, "tag" | "onOpen" | "onBump" | "onType"> & {
  rows: Product[];
  /** Поиск и категория: сменил их сам человек. */
  asked: string;
  /** Что сейчас в header, словом: появилась там ещё строка — товары уехали вниз. */
  above?: string;
  /** Сколько чего в заказе. */
  values: ReadonlyMap<number, number>;
  lastTime?: ReadonlyMap<number, { quantity: number | string }>;
  ref: RefObject<FlatList<Product> | null>;
  /** Насколько список прокручен. */
  y: SharedValue<number>;
  onScroll: AnimatedScrollViewProps["onScroll"];
  refreshControl?: React.ComponentProps<typeof Animated.FlatList>["refreshControl"];
  header?: React.ReactElement | null;
  empty: React.ReactElement;
  /** Место под последней строкой: плашка набранного и воздух над ней. */
  room: number;
}) {
  const view = useGoodsView(s => s.view);
  const tiles = useTiles();
  const last = rows.length - 1;
  const keep = useKeepInSight(ref, y, room);
  // «В прошлый раз» — ещё строка в карточке: приходит она позже, и всё под ней съезжает.
  const still = useSteady(rows.length ? `${header ? above : ""} ${lastTime?.size ?? 0} ${rows.map(p => p.id).join()}` : "", asked);
  const open = useCallback((p: Product) => { if (still()) onOpen(p); }, [still, onOpen]);
  const type = useCallback((p: Product) => { if (still()) onType(p); }, [still, onType]);
  const bump = useCallback((p: Product, by: number) => { if (still()) onBump(p, by); }, [still, onBump]);

  const renderItem = useCallback(({ item, index }: { item: Product; index: number }) => {
    const usual = Number(lastTime?.get(item.id)?.quantity) || undefined;
    const props = { product: item, value: values.get(item.id) ?? 0, lastTime: usual, tag, onOpen: open, onBump: bump, onType: type };
    return view === "rows"
      ? <GroupedCell first={index === 0} last={index === last}><GoodRow {...props} /></GroupedCell>
      : <GoodTile {...props} width={tiles.width} />;
  }, [view, tiles.width, last, values, lastTime, tag, open, bump, type]);

  const grid = view === "tiles";
  return (
    <KeepInSight value={keep}>
      <Animated.FlatList
        // Число колонок на ходу не меняют: у другого вида — другой список.
        key={grid ? `tiles-${tiles.columns}` : "rows"} numColumns={grid ? tiles.columns : 1} columnWrapperStyle={grid ? { gap: GAP } : undefined}
        ref={ref} data={rows} keyExtractor={p => String(p.id)} renderItem={renderItem}
        onScroll={onScroll} scrollEventThrottle={16} refreshControl={refreshControl} showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        initialNumToRender={grid ? 4 : 10} maxToRenderPerBatch={grid ? 4 : 10} windowSize={9}
        style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: 2, paddingBottom: room, gap: grid ? GAP : 0 }}
        ListHeaderComponent={header} ListEmptyComponent={empty}
      />
    </KeepInSight>
  );
}

/** Место под товары, пока каталог едет. */
export function GoodsSkeleton() {
  const view = useGoodsView(s => s.view);
  const tiles = useTiles();
  if (view === "rows") return <View style={{ paddingHorizontal: Spacing.lg }}><RowsSkeleton count={7} lead={52} /></View>;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP, paddingHorizontal: Spacing.lg, paddingTop: 2 }}>
      {Array.from({ length: tiles.columns * 3 }, (_, i) => <ShimmerSkeleton key={i} width={tiles.width} height={Math.round(tiles.width * 1.55)} radius={Radii.xl} />)}
    </View>
  );
}
