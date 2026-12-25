/** Общая корзина каталога, карточки товара и сканера: что в ней — и оформить. */
import React from "react";
import { type StyleProp, type ViewStyle } from "react-native";
import { router } from "expo-router";
import { useT } from "../../i18n";
import { ask } from "../../lib/ask";
import { plural } from "../../lib/plural";
import { formatMoney } from "../../store/branding";
import { useCartStore, useCartSummary } from "../../store/cart";
import { OrderBar } from "./OrderBar";

export function CartBar({ style }: { style?: StyleProp<ViewStyle> }) {
  const t = useT();
  const cart = useCartSummary();
  const clear = useCartStore(s => s.clear);
  if (cart.count === 0) return null;

  // Крестик стоит рядом с «Оформить»: набранное за полчаса одним промахом не стирают.
  const askClear = () => ask(
    t("Убрать всё из заказа?", "Buyurtmadan hammasini olib tashlaysizmi?"),
    t(`Набрано: ${cart.count} ${plural(cart.count, "товар", "товара", "товаров")} на ${formatMoney(cart.total)}.`, `Yig'ilgan: ${cart.count} ta tovar, ${formatMoney(cart.total)}.`),
    [{ text: t("Оставить", "Qoldirish"), style: "cancel" }, { text: t("Убрать", "Olib tashlash"), style: "destructive", onPress: () => clear() }],
  );
  return (
    <OrderBar testID="cart-bar" style={style} count={cart.count} total={cart.total} onClear={askClear}
      action={t("Оформить", "Rasmiylashtirish")} onAction={() => router.push({ pathname: "/order/new", params: { fromCart: "1" } })} />
  );
}
