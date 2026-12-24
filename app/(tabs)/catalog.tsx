/**
 * Каталог: найти товар и сразу набрать заказ.
 *
 * Каталог приходит целиком, и поиск идёт по нему прямо в телефоне: на каждую
 * букву сервер спрашивали зря, без связи поиск не работал вовсе, а товар,
 * найденный сервером по штрих-коду, экран потом сам же и прятал.
 */
import React, { useCallback, useMemo, useRef, useState } from "react";
import { View, type FlatList } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Product } from "../../src/api";
import { AmountWindow } from "../../src/components/goods/AmountWindow";
import { GoodsList, GoodsSkeleton } from "../../src/components/goods/GoodsList";
import { ViewButton } from "../../src/components/goods/ViewButton";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { SearchField } from "../../src/components/kit/SearchField";
import { FilterChips } from "../../src/components/kit/Segmented";
import { CART_BAR_ROOM, SCREEN_END } from "../../src/components/kit/sizes";
import { BarButton, TopBar } from "../../src/components/kit/TopBar";
import { CartBar } from "../../src/components/order/CartBar";
import { StaleNote } from "../../src/components/StaleNote";
import { useCatalog } from "../../src/hooks/useCatalog";
import { useGoodsFilter } from "../../src/hooks/useGoodsFilter";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useScrollTopOnChange } from "../../src/hooks/useScrollTopOnChange";
import { useScrollTopOnFocus } from "../../src/hooks/useScrollTopOnFocus";
import { useT } from "../../src/i18n";
import { ALL_GOODS } from "../../src/lib/goods";
import { errorText } from "../../src/lib/error-text";
import { openPlace } from "../../src/lib/open-place";
import { useAuthStore } from "../../src/store/auth";
import { useCartStore, useMyCartLines } from "../../src/store/cart";
import { useThemeColors } from "../../src/store/theme";
import { Spacing, safeBottomPadding } from "../../src/theme";

const KEYS = [["products"]];

export default function CatalogScreen({ over }: { /** Открыт поверх другого экрана, а не вкладкой: нужна стрелка назад. */ over?: boolean }) {
  const t = useT();
  const colors = useThemeColors();
  const role = useAuthStore(s => s.user?.role);
  const insets = useSafeAreaInsets();
  // Под вкладкой стоит панель вкладок, под открытым поверх экраном — сразу системная полоса.
  const floor = over ? safeBottomPadding(insets.bottom, Spacing.md) : Spacing.md;
  const listRef = useRef<FlatList<Product>>(null);
  const { y, onScroll } = useScrollBar();
  const [typing, setTyping] = useState<Product | null>(null);

  const canAccessAgent = role === "agent" || role === "supervisor" || role === "ceo" || role === "operator";
  const { query, products, savedAt } = useCatalog(canAccessAgent);
  const filter = useGoodsFilter(products);
  useRefreshOnFocus(KEYS);
  const { control } = usePullQueries(KEYS);
  useScrollTopOnFocus(listRef);
  useScrollTopOnChange(listRef, [filter.search, filter.chip]);

  // Строки копятся в корзине, заказ оформляется один раз на экране заказа.
  const add = useCartStore(s => s.add);
  const lines = useMyCartLines();
  const values = useMemo(() => new Map(lines.map(l => [l.productId, Number(l.quantity || 0)])), [lines]);
  const open = useCallback((p: Product) => router.push(`/product/${p.id}`), []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={over ? t("Товары", "Tovarlar") : t("Каталог", "Katalog")} y={y} onBack={over ? () => router.back() : undefined}
        right={<><ViewButton /><BarButton testID="catalog-scan" icon="maximize" label={t("Сканировать штрих-код", "Shtrix-kodni skanerlash")} onPress={() => openPlace("/(tabs)/barcode")} /></>}>
        <SearchField testID="catalog-search" value={filter.search} onChange={filter.setSearch} placeholder={t("Название, код или штрих-код", "Nomi, kodi yoki shtrix-kodi")} />
        {filter.chips.length > 1 ? <FilterChips testID="catalog-chip" items={filter.chips} value={filter.chip} home={ALL_GOODS} onChange={filter.setChip} /> : null}
      </TopBar>

      {!products ? (
        query.isError
          ? <EmptyNote icon="wifi-off" tone="red" title={t("Ошибка загрузки", "Yuklashda xatolik")} text={errorText(query.error)} action={query.isFetching ? t("Загружаю…", "Yuklanmoqda…") : t("Повторить", "Qayta urinish")} onAction={() => { if (!query.isFetching) void query.refetch(); }} />
          : <GoodsSkeleton />
      ) : (
        <GoodsList
          ref={listRef} tag="catalog" rows={filter.rows} values={values} onScroll={onScroll} refreshControl={control}
          onOpen={open} onBump={add} onType={setTyping} room={floor + (lines.length ? CART_BAR_ROOM : SCREEN_END)}
          header={savedAt ? <StaleNote at={Date.parse(savedAt)} /> : null}
          empty={filter.narrowed
            ? <EmptyNote icon="search" title={t("Товары не найдены", "Mahsulot topilmadi")} text={t("Попробуйте изменить запрос", "So'rovni o'zgartirib ko'ring")} />
            : <EmptyNote icon="package" title={t("Каталог пуст", "Katalog bo'sh")} text={t("Товары появятся, когда их заведут на складе", "Mahsulotlar omborga kiritilgach paydo bo'ladi")} />}
        />
      )}

      <CartBar style={{ position: "absolute", left: Spacing.md, right: Spacing.md, bottom: floor }} />
      <AmountWindow product={typing} value={typing ? values.get(typing.id) ?? 0 : 0} onSave={(p, amount) => add(p, amount - (values.get(p.id) ?? 0))} onClose={() => setTyping(null)} />
    </View>
  );
}
