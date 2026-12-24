/** Что набрано в заказ и одна дорога — оформить. Стоит внизу каталога и сканера. */
import React from "react";
import { Alert, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useT } from "../../i18n";
import { plural } from "../../lib/plural";
import { formatMoney } from "../../store/branding";
import { useCartStore, useCartSummary } from "../../store/cart";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { Button } from "../ui";

export function CartBar({ style }: { style?: StyleProp<ViewStyle> }) {
  const colors = useThemeColors();
  const t = useT();
  const cart = useCartSummary();
  const clear = useCartStore(s => s.clear);
  if (cart.count === 0) return null;

  // Крестик стоит рядом с «Оформить»: набранное за полчаса одним промахом не стирают.
  const askClear = () => Alert.alert(
    t("Убрать всё из заказа?", "Buyurtmadan hammasini olib tashlaysizmi?"),
    t(`Набрано: ${cart.count} ${plural(cart.count, "товар", "товара", "товаров")} на ${formatMoney(cart.total)}.`, `Yig'ilgan: ${cart.count} ta tovar, ${formatMoney(cart.total)}.`),
    [{ text: t("Оставить", "Qoldirish"), style: "cancel" }, { text: t("Убрать", "Olib tashlash"), style: "destructive", onPress: () => clear() }],
  );

  return (
    <View testID="cart-bar" style={[{ flexDirection: "row", alignItems: "center", gap: Spacing.sm, backgroundColor: colors.bg.card, borderRadius: Radii.xl, padding: Spacing.sm, paddingLeft: Spacing.base }, style]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, color: colors.text.secondary }} numberOfLines={1}>
          {t(`В заказе: ${cart.count} ${plural(cart.count, "товар", "товара", "товаров")}`, `Buyurtmada: ${cart.count} ta tovar`)}
        </Text>
        <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: colors.text.primary, fontVariant: ["tabular-nums"] }} numberOfLines={1} adjustsFontSizeToFit>{formatMoney(cart.total)}</Text>
      </View>
      <PressableScale accessibilityLabel={t("Очистить корзину", "Savatni tozalash")} onPress={askClear} hitSlop={{ top: 4, bottom: 4, left: 4, right: 0 }} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}>
        <Feather name="x" size={18} color={colors.text.secondary} />
      </PressableScale>
      <Button variant="primary" size="md" icon="arrow-right" onPress={() => router.push({ pathname: "/order/new", params: { fromCart: "1" } })}>
        {t("Оформить", "Rasmiylashtirish")}
      </Button>
    </View>
  );
}
