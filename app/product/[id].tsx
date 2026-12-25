/**
 * Товар: большое фото, цена с остатком и набор в заказ.
 *
 * Данные — тот же каталог, что и у вкладки (useCatalog): второго похода в сеть
 * нет, а без связи подхватывается отложенная копия.
 *
 * Кнопка внизу открывала новый заказ на ОДИН этот товар, мимо корзины: пять
 * товаров с карточек — пять заказов. Теперь она кладёт в ту же корзину, что
 * каталог и сканер, и после этого ведёт оформлять всё набранное.
 */
import React, { useMemo, useState } from "react";
import { Text, View } from "react-native";
import Animated, { Extrapolation, interpolate, useAnimatedStyle } from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import { useLocalSearchParams, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Product } from "../../src/api";
import { FadeInItem, PressableScale, ShimmerSkeleton } from "../../src/components/Animated";
import { AmountWindow } from "../../src/components/goods/AmountWindow";
import { useGoodWords } from "../../src/components/goods/good-words";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { FactRow } from "../../src/components/kit/FactRow";
import { Group, SectionHead } from "../../src/components/kit/Group";
import { MiniButton } from "../../src/components/kit/MiniButton";
import { Money } from "../../src/components/kit/Money";
import { TOP_BAR_HEIGHT } from "../../src/components/kit/sizes";
import { Stepper } from "../../src/components/kit/Stepper";
import { OnBackdrop, useWell } from "../../src/components/kit/tone";
import { TopBar } from "../../src/components/kit/TopBar";
import { SecureImage } from "../../src/components/SecureImage";
import { StaleNote } from "../../src/components/StaleNote";
import { useCatalog } from "../../src/hooks/useCatalog";
import { useContentWidth } from "../../src/hooks/useContentWidth";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useT } from "../../src/i18n";
import { errorText } from "../../src/lib/error-text";
import { plural } from "../../src/lib/plural";
import { dots } from "../../src/lib/text";
import { formatQty } from "../../src/lib/units";
import { formatMoney } from "../../src/store/branding";
import { useCartStore, useCartSummary, useMyCartLines } from "../../src/store/cart";
import { useThemeColors, useThemeStore } from "../../src/store/theme";
import { Radii, Spacing, Typography, safeBottomPadding, soft } from "../../src/theme";
import { FitText } from "../../src/components/kit/FitText";

const num = (v: number | string | null | undefined): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useThemeColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { query: { isLoading, isError, error, refetch, isFetching }, products, savedAt } = useCatalog();
  const product = useMemo(() => products?.find(p => p.id === Number(id)) ?? null, [products, id]);

  if (product) return <ProductPage product={product} savedAt={savedAt} />;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      {isLoading && !products ? (
        <View style={{ padding: Spacing.lg, paddingTop: insets.top + Spacing.lg, gap: Spacing.md }}>
          <ShimmerSkeleton height={300} radius={Radii.xl} />
          <ShimmerSkeleton height={72} radius={Radii.xl} />
          <ShimmerSkeleton height={220} radius={Radii.xl} />
        </View>
      ) : (
        <>
          {/* Со стрелкой назад: на iPhone без неё из «не найден» не выйти, пока не догадаешься смахнуть. */}
          <TopBar title={t("Товар", "Tovar")} onBack={() => router.back()} />
          <EmptyNote
            icon={isError ? "wifi-off" : "search"} tone={isError ? "red" : "brand"}
            title={isError ? t("Ошибка загрузки", "Yuklashda xato") : t("Товар не найден", "Mahsulot topilmadi")}
            text={isError ? errorText(error) : t("Его могли снять с продажи.", "U sotuvdan olingan bo'lishi mumkin.")}
            action={isFetching ? t("Загружаю…", "Yuklanmoqda…") : t("Повторить", "Qayta urinish")} onAction={() => { if (!isFetching) void refetch(); }}
          />
        </>
      )}
    </View>
  );
}

function ProductPage({ product, savedAt }: { product: Product; savedAt: string | null }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const well = useWell();
  const insets = useSafeAreaInsets();
  const t = useT();
  const { y, onScroll } = useScrollBar();
  const { control } = usePullQueries([["products"]]);
  const photoH = Math.min(Math.round(useContentWidth() * 0.9), 420);
  const w = useGoodWords(product, 0);
  const packSize = num(product.packSize), weight = num(product.unitWeight);
  const sub = dots(product.category, product.code && t(`арт. ${product.code}`, `art. ${product.code}`));
  const small = { fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary } as const;

  // Фото уехало под край — сверху остаётся полоса с названием, как у любого экрана.
  // Сперва полоса, потом слова: поверх упаковки название не ложится и на миг.
  const edge = photoH - insets.top - TOP_BAR_HEIGHT;
  const bar = useAnimatedStyle(() => ({ opacity: interpolate(y.get(), [edge, edge + 12], [0, 1], Extrapolation.CLAMP) }));
  const barTitle = useAnimatedStyle(() => ({ opacity: interpolate(y.get(), [edge + 14, edge + 38], [0, 1], Extrapolation.CLAMP) }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: Spacing.xl }}>
        {/* Название — под фотографией, а не поверх: длинное закрывало упаковку, по которой товар и узнают. */}
        <View testID="product-photo" style={{ height: photoH, alignItems: "center", justifyContent: "center", backgroundColor: well }}>
          {product.photoUrl
            ? <SecureImage uri={product.photoUrl} style={{ width: "100%", height: "100%", position: "absolute" }} resizeMode="cover" />
            : <Feather name="package" size={72} color={colors.text.tertiary} />}
          <View style={{ position: "absolute", top: insets.top + 13, right: Spacing.lg, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 5, borderRadius: Radii.full, backgroundColor: colors.bg.card }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: w.has ? colors.status.success : colors.status.danger }} />
            <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: Typography.fontSemibold, fontSize: 12.5, lineHeight: 17, color: colors.text.primary }}>{w.has ? dots(w.stock !== null && t("В наличии", "Bor"), w.left) : t("Нет в наличии", "Omborda yo'q")}</Text>
          </View>
        </View>

        <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.base, gap: Spacing.md }}>
          <View>
            <Text accessibilityRole="header" style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xxl, lineHeight: 30, letterSpacing: -0.3, color: colors.text.primary }}>{product.name}</Text>
            {sub ? <Text style={[small, { marginTop: 3 }]}>{sub}</Text> : null}
          </View>
          {savedAt ? <StaleNote at={Date.parse(savedAt)} /> : null}

          {/* Цена и остаток — первое, что спрашивают у прилавка. */}
          <Group>
            <View style={{ flexDirection: "row", gap: Spacing.lg, padding: Spacing.lg }}>
              <View testID="product-price" style={{ flex: 1.35, minWidth: 0 }}>
                <Text style={small}>{t(`Цена за ${w.unit}`, `Narxi (1 ${w.unit})`)}</Text>
                <Money value={w.price} size={26} unitSize={15} color={colors.text.primary} unitColor={colors.text.tertiary} />
                {w.was ? <Text testID="product-was" style={[small, { color: colors.text.tertiary, textDecorationLine: "line-through" }]}>{w.was}</Text> : null}
              </View>
              <View style={{ width: 1, backgroundColor: colors.border.subtle }} />
              <View testID="product-stock" style={{ flex: 1, minWidth: 0 }}>
                <Text style={small}>{t("Остаток", "Qoldiq")}</Text>
                <FitText style={{ fontFamily: Typography.fontExtraBold, fontSize: 26, lineHeight: 32, letterSpacing: -0.5, color: w.has ? colors.text.primary : colors.status.dangerInk, fontVariant: ["tabular-nums"] }}>
                  {w.stock === null ? "—" : formatQty(w.stock)}{w.stock === null ? null : <Text style={{ fontFamily: Typography.fontSemibold, fontSize: 15, letterSpacing: 0, color: colors.text.tertiary }}> {w.unit}</Text>}
                </FitText>
              </View>
            </View>
          </Group>

          {w.until ? (
            <View testID="product-sell-first" style={{ flexDirection: "row", alignItems: "flex-start", gap: Spacing.md, padding: Spacing.base, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: colors.status.warningDim }}>
              <Feather name="clock" size={18} color={colors.status.warningInk} style={{ marginTop: 1 }} />
              <Text style={{ flex: 1, fontFamily: Typography.fontRegular, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.primary }}>
                <Text style={{ fontFamily: Typography.fontBold }}>{w.state}. </Text>
                {t(`Уценка ${w.until}: у партии кончается срок — предложите магазину в первую очередь.`, `${w.until} arzonlashtirilgan: partiya muddati tugayapti — do'konga birinchi taklif qiling.`)}
              </Text>
            </View>
          ) : null}

          <FadeInItem>
            <Group>
              {product.code ? <FactRow icon="hash" label={t("Артикул", "Artikul")} value={product.code} selectable /> : null}
              {product.barcode ? <FactRow icon="maximize" label={t("Штрих-код", "Shtrix-kod")} value={product.barcode} selectable /> : null}
              {product.category ? <FactRow icon="tag" label={t("Категория", "Kategoriya")} value={product.category} /> : null}
              {packSize > 0 ? <FactRow icon="box" label={t("Упаковка", "Qadoq")} value={dots(`${formatQty(packSize)} ${w.unit}`, product.packLabel)} /> : null}
              {weight > 0 ? <FactRow icon="anchor" label={t("Вес единицы", "Birlik og'irligi")} value={t(`${formatQty(weight)} кг`, `${formatQty(weight)} kg`)} /> : null}
              {!product.code && !product.barcode && !product.category && !(packSize > 0) && !(weight > 0) ? (
                <Text style={[small, { padding: Spacing.lg }]}>{t("Сведения о товаре не заполнены", "Mahsulot ma'lumotlari to'ldirilmagan")}</Text>
              ) : null}
            </Group>
          </FadeInItem>

          {product.description ? (
            <FadeInItem delay={40}>
              <SectionHead title={t("Описание", "Tavsif")} />
              <Group><Text selectable style={{ padding: Spacing.lg, fontFamily: Typography.fontRegular, fontSize: Typography.size.md, lineHeight: 22, color: colors.text.primary }}>{product.description}</Text></Group>
            </FadeInItem>
          ) : null}
        </View>
      </Animated.ScrollView>

      <View pointerEvents="box-none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top + TOP_BAR_HEIGHT }}>
        <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, justifyContent: "flex-end", paddingLeft: 68, paddingRight: Spacing.lg, backgroundColor: colors.bg.primary }, bar]}>
          <Animated.View style={[{ height: TOP_BAR_HEIGHT, justifyContent: "center" }, barTitle]}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.3} importantForAccessibility="no" accessibilityElementsHidden style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: colors.text.primary }}>{product.name}</Text>
          </Animated.View>
          <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 1, backgroundColor: colors.border.default }} />
        </Animated.View>
        <PressableScale onPress={() => router.back()} haptic="none" accessibilityLabel={t("Назад", "Orqaga")}
          style={{ position: "absolute", top: insets.top + 4, left: Spacing.md, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.card, ...soft(isDark).raisedSm }}>
          <Feather name="arrow-left" size={21} color={colors.text.primary} />
        </PressableScale>
      </View>

      <OrderPanel product={product} />
    </View>
  );
}

/** Количество и кнопка — вне прокрутки: они обязаны быть видны всегда. */
function OrderPanel({ product }: { product: Product }) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const t = useT();
  const add = useCartStore(s => s.add);
  const put = useCartStore(s => s.put);
  const inCart = Number(useMyCartLines().find(l => l.productId === product.id)?.quantity ?? 0);
  const cart = useCartSummary();
  const [wanted, setWanted] = useState(1);
  const [typing, setTyping] = useState(false);
  const w = useGoodWords(product, 0);
  const amount = inCart || wanted;
  const bump = (delta: number) => { if (inCart) add(product, delta); else setWanted(n => Math.max(1, n + delta)); };

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: safeBottomPadding(insets.bottom), backgroundColor: colors.bg.primary, borderTopWidth: 1, borderTopColor: colors.border.subtle }}>
      <OnBackdrop value>{w.has ? (
        <>
          <View style={{ width: 136 }}>
            <Stepper testID="qty" value={formatQty(amount)} onLess={() => bump(-1)} onMore={() => bump(1)} lessOff={!inCart && amount <= 1} moreOff={w.stock !== null && amount >= w.stock} onType={() => setTyping(true)} />
          </View>
          {inCart
            ? <MiniButton testID="product-checkout" tone="solid" height={50} grow label={t(`Оформить · ${cart.count} ${plural(cart.count, "товар", "товара", "товаров")}`, `Rasmiylashtirish · ${cart.count} ta`)} onPress={() => router.push({ pathname: "/order/new", params: { fromCart: "1" } })} />
            : <MiniButton testID="product-add" tone="solid" height={50} grow label={t(`В заказ · ${formatMoney(w.price * amount)}`, `Buyurtmaga · ${formatMoney(w.price * amount)}`)} onPress={() => { add(product, amount); setWanted(1); }} />}
        </>
      ) : <MiniButton tone="quiet" icon="slash" height={50} grow disabled label={t("Нет в наличии", "Omborda yo'q")} onPress={() => {}} />}</OnBackdrop>
      <AmountWindow product={typing ? product : null} value={inCart} onSave={put} onClose={() => setTyping(false)} />
    </View>
  );
}
