// Warehouse Pro — Catalog v2 (cold palette, Card from ui.tsx)
// Касание карточки открывает экран товара (app/product/[id]); корзинка на
// карточке — быстрый заказ одной позиции, как и раньше.
import React, { useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import { useCatalog } from "../../src/hooks/useCatalog";
import { useContentWidth } from "../../src/hooks/useContentWidth";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useScrollTopOnFocus } from "../../src/hooks/useScrollTopOnFocus";
import { useScrollTopOnChange } from "../../src/hooks/useScrollTopOnChange";
import {
  View, Text, FlatList, TouchableOpacity,
  ScrollView,
} from "react-native";
import { router } from "expo-router";
import Feather from "@expo/vector-icons/Feather";
import type { Product } from "../../src/api";
import { useThemeColors, useThemeStore } from "../../src/store/theme";
import { useAuthStore } from "../../src/store/auth";
import { Typography, Spacing, Radii, ThemeColors, soft, BOTTOM_TAB_HEIGHT } from "../../src/theme";
import { useCartStore, useMyCartLines } from "../../src/store/cart";
import { haptic } from "../../src/lib/haptics";
import { SearchInput, Card, Button } from "../../src/components/ui";
import { SecureImage } from "../../src/components/SecureImage";
import { StaleNote } from "../../src/components/StaleNote";
import { CartBar } from "../../src/components/order/CartBar";
import { TopBar } from "../../src/components/kit/TopBar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatMoney } from "../../src/store/branding";
import { errorText } from "../../src/lib/error-text";
import { useT, useLang } from "../../src/i18n";
/*
  Своей таблицы единиц у каталога больше нет — она была третьей в приложении и
  расходилась с остальными: box здесь звался «ящ», а строки block не было
  вовсе, и товар в блоках подписывался кодом из базы. Помощник количества тоже
  жил здесь один, а корзина нового заказа печатала тот же остаток как есть.
*/
import { unitShort, formatQty } from "../../src/lib/units";
import { liveMarkdown, sellFirstCount, sellFirstOnTop, priceBeforeMarkdown, markdownUntil } from "../../src/lib/sell-first";

const NOTHING: Product[] = [];

// ── Hero Product Card ────────────────────────────────────────────────────────
function ProductCard({
  product, colors, isDark, onPress, onAdd, onRemove, inCart, fmt, cardWidth }: {
  product: Product; colors: ThemeColors; isDark: boolean; onPress: () => void; onAdd: () => void; onRemove: () => void;
  /** Сколько уже в корзине — 0, если нет. */
  inCart: number;
  fmt: (v: number | string | null | undefined) => string; cardWidth: number;
}) {
  const t = useT();
  const lang = useLang();
  const hasPhoto = !!product.photoUrl;
  const inStock = Number(product.available) > 0;
  const imgHeight = cardWidth * 0.7;
  // Уценка по сроку (lib/sell-first): бирка «Продать первым» вместо «В наличии»
  // и прежняя цена зачёркнутой под ценой — как на вебе (веб #157).
  const mark = inStock ? liveMarkdown(product) : null;
  const was = priceBeforeMarkdown(product);

  return (
    <TouchableOpacity activeOpacity={0.9} onPress={onPress} style={{ width: cardWidth, marginBottom: Spacing.base }}>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        {/* Big photo */}
        <View style={{ width: "100%", height: imgHeight, backgroundColor: colors.bg.elevated }}>
          {hasPhoto ? (
            <SecureImage uri={product.photoUrl} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Feather name="package" size={40} color={colors.text.muted} />
            </View>
          )}
          {/* Stock badge. Непрозрачная плашка карточки, а не successDim:
              тот прозрачен на 87 %, и зелёные буквы на фото арбуза или мяса
              не читались. Цвет состояния несёт точка (status.* — заливки, не
              чернила, см. theme.ts), надпись — основными чернилами. */}
          <View testID={mark ? `catalog-sell-first-${product.id}` : undefined} style={{ position: "absolute", top: Spacing.sm, left: Spacing.sm, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: colors.bg.card, borderRadius: Radii.full, paddingHorizontal: 8, paddingVertical: 4, ...soft(isDark).raisedSm }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: !inStock ? colors.status.danger : mark ? colors.status.warning : colors.status.success }} />
            <Text style={{ color: colors.text.primary, fontSize: 11, fontFamily: Typography.fontSemibold }}>{!inStock ? t("Нет", "Yo'q") : mark ? t("Продать первым", "Birinchi sotish") : t("В наличии", "Bor")}</Text>
          </View>
          {/* В корзину: одно нажатие — одна единица; в корзине — степпер. */}
          {inStock && (inCart > 0 ? (
            <View style={{ position: "absolute", bottom: Spacing.sm, right: Spacing.sm, flexDirection: "row", alignItems: "center", backgroundColor: colors.accent.primary, borderRadius: 20, height: 36 }}>
              <TouchableOpacity accessibilityLabel={t("Меньше", "Kamroq")} onPress={(e) => { e.stopPropagation(); haptic("light"); onRemove(); }} style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
                <Feather name="minus" size={16} color={colors.brand.ink} />
              </TouchableOpacity>
              <Text style={{ minWidth: 18, textAlign: "center", color: colors.brand.ink, fontFamily: Typography.fontBold, fontSize: Typography.size.sm }}>{inCart}</Text>
              <TouchableOpacity accessibilityLabel={t("Больше", "Ko'proq")} disabled={inCart >= Number(product.available)} onPress={(e) => { e.stopPropagation(); haptic("light"); onAdd(); }} style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
                <Feather name="plus" size={16} color={colors.brand.ink} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity accessibilityLabel={t("В корзину", "Savatga")} onPress={(e) => { e.stopPropagation(); haptic("light"); onAdd(); }}
              style={{ position: "absolute", bottom: Spacing.sm, right: Spacing.sm, width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accent.primary, alignItems: "center", justifyContent: "center" }}>
              <Feather name="shopping-cart" size={16} color={colors.brand.ink} />
            </TouchableOpacity>
          ))}
        </View>
        {/* Info */}
        <View style={{ padding: Spacing.md }}>
          <Text style={{ fontSize: Typography.size.base, fontFamily: Typography.fontSemibold, color: colors.text.primary, marginBottom: 4 }} numberOfLines={2}>{product.name}</Text>
          {product.code && <Text style={{ fontSize: 11, color: colors.text.muted, fontFamily: Typography.fontMono, marginBottom: 6 }}>{t("Артикул", "Artikul")}: {product.code}</Text>}
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: Typography.size.lg, fontFamily: Typography.fontBold, color: colors.accent.primary }}>{fmt(product.unitPrice)}<Text style={{ fontSize: Typography.size.xs, color: colors.text.muted }}>/{unitShort(product.unit, lang)}</Text></Text>
            {inStock && <Text style={{ fontSize: Typography.size.xs, color: colors.status.success, fontFamily: Typography.fontMedium }}>{formatQty(product.available)} {unitShort(product.unit, lang)}</Text>}
          </View>
          {mark && (
            <Text testID={`catalog-markdown-${product.id}`} numberOfLines={1} style={{ fontSize: 11, color: colors.text.muted, fontFamily: Typography.fontMedium, marginTop: 2 }}>
              {was && <Text testID={`catalog-was-${product.id}`} style={{ textDecorationLine: "line-through" }}>{fmt(was)}</Text>}
              {t(`${was ? " · " : ""}до ${markdownUntil(mark)}`, `${was ? " · " : ""}${markdownUntil(mark)} gacha`)}
            </Text>
          )}
        </View>
      </Card>
    </TouchableOpacity>
  );
}

export default function CatalogScreen({ over }: { /** Открыт поверх другого экрана, а не вкладкой: нужна стрелка назад. */ over?: boolean }) {
  const isDark = useThemeStore(s => s.isDark);
  // Вкладку не размонтируют при переключении, поэтому запрос уходит один раз
  // за запуск. Здесь данные этого экрана помечаются устаревшими при возврате
  // на него — подробности в самом хуке.
  useRefreshOnFocus([["products"]]);
  const SCREEN_W = useContentWidth();
  const CARD_W = useMemo(() => (SCREEN_W - Spacing.base * 2 - Spacing.md) / 2, [SCREEN_W]);
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const t = useT();
  const user = useAuthStore(s => s.user);

  const [search, setSearch] = useState("");
  const [selectedCat, setSelectedCat] = useState("all");
  const [sellFirst, setSellFirst] = useState(false);
  const listRef = useRef<FlatList>(null);
  useScrollTopOnFocus(listRef);
  useScrollTopOnChange(listRef, [search, selectedCat, sellFirst]);
  // Корзина: строки копятся здесь, заказ оформляется один раз на экране заказа.
  const cartAdd = useCartStore(s => s.add);
  const cartLines = useMyCartLines();
  const inCart = useMemo(() => new Map(cartLines.map(l => [l.productId, Number(l.quantity || 0)])), [cartLines]);

  const canAccessAgent = user?.role === "agent" || user?.role === "supervisor" || user?.role === "ceo" || user?.role === "operator";
  /*
    Каталог приходит целиком, и поиск идёт по нему прямо в телефоне: на каждую
    букву сервер спрашивали зря, без связи поиск не работал вовсе, а товар,
    найденный сервером по штрих-коду, экран потом сам же и прятал.
  */
  const { query, products: loaded, savedAt } = useCatalog(canAccessAgent);
  const { isError, error, refetch, isFetching } = query;
  const { control } = usePullQueries([["products"]]);
  const all = loaded ?? NOTHING;
  // Набор букв не ждёт, пока пересчитается сетка: телефон послабее на этом заикался.
  const wanted = useDeferredValue(search);

  // Из самих товаров: фишки есть и без связи, и пустой категории среди них нет.
  const categories = useMemo(() => {
    const names = new Map<string, string>();
    for (const p of all) { const name = p.category?.trim(); if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name); }
    const list = [...names].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label));
    return [{ key: "all", label: t("Все", "Hammasi") }, ...list];
  }, [all, t]);

  /*
    «Продать первым» — товары с уценкой по сроку (lib/sell-first): директор
    уценил партию, которая иначе сгорит. Они стоят в начале сетки и собраны в
    отдельную фишку — агент предлагает их магазину первыми. Без связи — из
    копии на диске: кончившаяся там уценка не считается.
  */
  const sellFirstN = useMemo(() => sellFirstCount(all), [all]);
  // Уценок не стало (обновился каталог) — нажатая фишка не прячет весь список.
  const sellFirstOn = sellFirst && sellFirstN > 0;

  const filtered = useMemo(() => {
    const q = wanted.trim().toLowerCase();
    let result = q ? all.filter(p => [p.name, p.code, p.category, p.barcode].some(v => v?.toLowerCase().includes(q))) : all;
    if (selectedCat !== "all") result = result.filter(p => p.category?.trim().toLowerCase() === selectedCat);
    if (sellFirstOn) result = result.filter(p => liveMarkdown(p));
    return sellFirstOnTop(result);
  }, [all, wanted, selectedCat, sellFirstOn]);
  const narrowed = !!search || selectedCat !== "all" || sellFirstOn;

  const fmt = useCallback((v: number | string | null | undefined) => {
    return formatMoney(v);
  }, []);

  const handleAdd = useCallback((product: Product, delta: number) => {
    cartAdd(product, delta);
  }, [cartAdd]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      {/* Header */}
      <TopBar title={over ? t("Товары", "Tovarlar") : t("Каталог", "Katalog")} onBack={over ? () => router.back() : undefined}>
        <View style={{ paddingHorizontal: Spacing.base, paddingBottom: Spacing.md }}>
          <SearchInput value={search} onChangeText={setSearch} placeholder={t("Поиск товаров…", "Mahsulot qidirish…")} />
        </View>
      </TopBar>

      {/* Category chips.
          flexGrow/flexShrink: 0 обязательны: у ScrollView по умолчанию
          flex-сжатие, и в колонке рядом с сеткой flex: 1 лента сжималась в
          полоску — чипы уходили под фото (кадр лендинга 25.09.2026). */}
      {/* Фишки — 44 точки, как все цели касания (стояло 36: мимо попадали;
          веб поднял их до 44 в #157 тем же доводом). */}
      {(categories.length > 1 || sellFirstN > 0) && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, flexShrink: 0, marginBottom: Spacing.base }}
          contentContainerStyle={{ paddingHorizontal: Spacing.base, gap: Spacing.sm }}>
          {sellFirstN > 0 && (
            <TouchableOpacity testID="catalog-chip-sell-first" accessibilityRole="button" accessibilityState={{ selected: sellFirstOn }} onPress={() => setSellFirst(v => !v)}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: sellFirstOn ? colors.status.warningDim : colors.bg.elevated, borderRadius: Radii.full, ...(sellFirstOn ? soft(isDark).raisedSm : soft(isDark).inset), paddingHorizontal: 16, minHeight: 44, justifyContent: "center" }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.status.warning }} />
              <Text style={{ color: sellFirstOn ? colors.text.primary : colors.text.secondary, fontSize: Typography.size.sm, fontFamily: Typography.fontSemibold }}>{t(`Продать первым · ${sellFirstN}`, `Birinchi sotish · ${sellFirstN}`)}</Text>
            </TouchableOpacity>
          )}
          {categories.length > 1 && categories.map(cat => {
            const active = selectedCat === cat.key;
            return (
              <TouchableOpacity key={cat.key} onPress={() => setSelectedCat(cat.key)}
                style={{ backgroundColor: active ? colors.accent.primary : colors.bg.elevated, borderRadius: Radii.full, ...(active ? soft(isDark).raisedSm : soft(isDark).inset), paddingHorizontal: 16, paddingVertical: 8, minHeight: 44, justifyContent: "center" }}>
                <Text style={{ color: active ? colors.brand.ink : colors.text.secondary, fontSize: Typography.size.sm, fontFamily: Typography.fontSemibold, textAlign: "center" }}>{cat.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* Products — 2-column grid with big images */}
      {isError && !loaded ? (
        <View style={{ alignItems: "center", paddingVertical: 80, paddingHorizontal: Spacing.xl }}>
          <View style={{ width: 72, height: 72, borderRadius: Radii.xl, backgroundColor: colors.status.dangerDim, alignItems: "center", justifyContent: "center", marginBottom: Spacing.md }}>
            <Feather name="wifi-off" size={32} color={colors.status.danger} />
          </View>
          <Text style={{ color: colors.text.secondary, fontSize: Typography.size.lg, fontFamily: Typography.fontSemibold }}>{t("Ошибка загрузки", "Yuklashda xatolik")}</Text>
          <Text style={{ color: colors.text.muted, fontSize: Typography.size.sm, marginTop: 4, textAlign: "center" }}>{error ? errorText(error) : t("Проверьте подключение", "Ulanishni tekshiring")}</Text>
          {/*
            Повторить было нечем. Сетка с потягиванием вниз в этой ветке не
            рисуется вовсе, а другого способа перезапустить запрос нет: агент в
            первый день на телефоне, без сохранённого кэша, упирался в эту
            надпись и перезапускал приложение.
          */}
          <Button onPress={() => { void refetch(); }} loading={isFetching} style={{ marginTop: Spacing.lg }}>
            {t("Повторить", "Qayta urinish")}
          </Button>
        </View>
      ) : !loaded ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: Spacing.md, paddingHorizontal: Spacing.base }}>
          {[1, 2, 3, 4].map(i => (
            <View key={i} style={{ width: CARD_W, height: 220, borderRadius: Radii.xl, backgroundColor: colors.bg.elevated, opacity: 0.5 }} />
          ))}
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={filtered}
          keyExtractor={item => String(item.id)}
          numColumns={2}
          columnWrapperStyle={{ gap: Spacing.md, paddingHorizontal: Spacing.base }}
          contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
          showsVerticalScrollIndicator={false}
          // Потягивание вниз не работало на этом экране никогда — ни при
          // ошибке, ни на успешно загруженном каталоге.
          refreshControl={control}
          ListHeaderComponent={savedAt ? <View style={{ paddingHorizontal: Spacing.base }}><StaleNote at={Date.parse(savedAt)} /></View> : null}
          renderItem={({ item }) => (
            <ProductCard
              product={item} colors={colors} isDark={isDark}
              onPress={() => router.push(`/product/${item.id}`)}
              onAdd={() => handleAdd(item, 1)} onRemove={() => handleAdd(item, -1)}
              inCart={inCart.get(item.id) ?? 0} fmt={fmt} cardWidth={CARD_W} />
          )}
          ListEmptyComponent={
            <View style={{ alignItems: "center", paddingVertical: 80, paddingHorizontal: Spacing.xl }}>
              <View style={{ width: 72, height: 72, borderRadius: Radii.xl, backgroundColor: colors.bg.elevated, alignItems: "center", justifyContent: "center", marginBottom: Spacing.md }}>
                <Feather name="search" size={32} color={colors.text.muted} />
              </View>
              {/* Пустой каталог — это пустой каталог, а не «введите запрос»:
                  список товаров приходит и без поиска. */}
              <Text style={{ color: colors.text.secondary, fontSize: Typography.size.lg, fontFamily: Typography.fontSemibold }}>
                {narrowed ? t("Товары не найдены", "Mahsulot topilmadi") : t("Каталог пуст", "Katalog bo'sh")}
              </Text>
              <Text style={{ color: colors.text.muted, fontSize: Typography.size.sm, marginTop: 4, textAlign: "center" }}>
                {narrowed ? t("Попробуйте изменить запрос", "So'rovni o'zgartirib ko'ring") : t("Товары появятся, когда их заведут на складе", "Mahsulotlar omborga kiritilgach paydo bo'ladi")}
              </Text>
            </View>
          }
        />
      )}

      <CartBar style={{ position: "absolute", left: Spacing.base, right: Spacing.base, bottom: insets.bottom + BOTTOM_TAB_HEIGHT, ...soft(isDark).raisedSm }} />
    </View>
  );
}
