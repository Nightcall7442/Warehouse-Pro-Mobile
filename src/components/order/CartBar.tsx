/** Что набрано в заказ и одна дорога — оформить. Стоит внизу каталога и сканера. */
import React from "react";
import { Alert, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useT } from "../../i18n";
import { plural } from "../../lib/plural";
import { formatMoney } from "../../store/branding";
import { useCartStore, useCartSummary } from "../../store/cart";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { FadeInItem, PressableScale } from "../Animated";
import { MiniButton } from "../kit/MiniButton";

export function CartBar({ style }: { style?: StyleProp<ViewStyle> }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const cart = useCartSummary();
  const clear = useCartStore(s => s.clear);
  if (cart.count === 0) return null;

  const goods = t(`${cart.count} ${plural(cart.count, "товар", "товара", "товаров")}`, `${cart.count} ta tovar`);
  // Крестик стоит рядом с «Оформить»: набранное за полчаса одним промахом не стирают.
  const askClear = () => Alert.alert(
    t("Убрать всё из заказа?", "Buyurtmadan hammasini olib tashlaysizmi?"),
    t(`Набрано: ${goods} на ${formatMoney(cart.total)}.`, `Yig'ilgan: ${goods}, ${formatMoney(cart.total)}.`),
    [{ text: t("Оставить", "Qoldirish"), style: "cancel" }, { text: t("Убрать", "Olib tashlash"), style: "destructive", onPress: () => clear() }],
  );

  // В светлой теме плашка тёмная: белая на белых карточках терялась.
  const [bg, ink, quiet] = isDark ? [colors.bg.elevated, colors.text.primary, colors.text.secondary] : [colors.text.primary, colors.bg.card, colors.border.strong];
  return (
    <FadeInItem style={style}>
      <View testID="cart-bar" style={{ flexDirection: "row", alignItems: "center", gap: Spacing.xs, minHeight: 64, paddingLeft: Spacing.base, paddingRight: 10, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: bg, boxShadow: isDark ? "0 8px 24px rgba(0,0,0,0.45)" : "0 8px 24px rgba(19,32,30,0.28)" }}>
        <View accessible accessibilityLabel={t(`В заказе: ${goods}, ${formatMoney(cart.total)}`, `Buyurtmada: ${goods}, ${formatMoney(cart.total)}`)} style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: quiet }} numberOfLines={1}>{goods}</Text>
          <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, lineHeight: 23, color: ink, fontVariant: ["tabular-nums"] }} numberOfLines={1} adjustsFontSizeToFit>{formatMoney(cart.total)}</Text>
        </View>
        <PressableScale accessibilityLabel={t("Очистить корзину", "Savatni tozalash")} onPress={askClear} hitSlop={{ top: 4, bottom: 4, left: 4, right: 0 }} style={{ width: 40, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Feather name="x" size={18} color={quiet} />
        </PressableScale>
        <MiniButton tone="solid" height={46} label={t("Оформить", "Rasmiylashtirish")} style={{ paddingHorizontal: Spacing.lg }} onPress={() => router.push({ pathname: "/order/new", params: { fromCart: "1" } })} />
      </View>
    </FadeInItem>
  );
}
