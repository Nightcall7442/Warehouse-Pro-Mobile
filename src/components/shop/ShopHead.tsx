/**
 * Лицо магазина: фото витрины, имя, где он и чей.
 *
 * Имя — под фотографией, а не поверх неё: по снимку магазин и узнают. Без
 * снимка вместо пустой заливки в четверть экрана — плашка с инициалами и
 * фотоаппаратом: нажал — снял.
 */
import React from "react";
import { ActivityIndicator, Text, View, type LayoutChangeEvent } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { Shop } from "../../api";
import { useContentWidth } from "../../hooks/useContentWidth";
import { useT } from "../../i18n";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { PressableScale } from "../Animated";
import { SecureImage } from "../SecureImage";
import { StatePill } from "../kit/Group";
import { ShopAvatar } from "../kit/ShopAvatar";

export function ShopHead({ shop, visitedAt, planned, onPhoto, sending, onNameLayout }: {
  shop: Shop;
  /** Визит на сегодня отмечен: в котором часу. */
  visitedAt?: string | null;
  /** Визит на сегодня назначен и ещё не отмечен. */
  planned?: boolean;
  onPhoto: () => void;
  /** Снимок уходит на сервер. */
  sending: boolean;
  /** Где кончается имя: дальше его повторяет верхняя полоса. */
  onNameLayout: (e: LayoutChangeEvent) => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const width = useContentWidth() - Spacing.lg * 2;
  const place = [shop.address, shop.city, shop.district].map(x => x?.trim()).filter(Boolean).join(", ");
  const small = { fontFamily: Typography.fontMedium, fontSize: Typography.size.md, lineHeight: 21, color: colors.text.secondary } as const;
  const shoot = shop.photoUrl ? t("Сменить фото магазина", "Do'kon rasmini almashtirish") : t("Добавить фото магазина", "Do'kon rasmini qo'shish");

  const words = (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Text accessibilityRole="header" selectable style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xxl, lineHeight: 30, letterSpacing: -0.3, color: colors.text.primary }}>{shop.name}</Text>
      {place ? <Text style={[small, { marginTop: 3 }]}>{place}</Text> : null}
      {shop.ownerName ? <Text style={[small, { color: colors.text.tertiary }]}>{t("Владелец", "Egasi")}: {shop.ownerName}</Text> : null}
    </View>
  );
  const pills = shop.status === "inactive" || visitedAt || planned ? (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm }}>
      {shop.status === "inactive" ? <StatePill tone="muted" label={t("Неактивен", "Faol emas")} /> : null}
      {visitedAt ? <StatePill tone="success" label={t(`Посещён сегодня ${visitedAt}`, `Bugun borildi ${visitedAt}`)} /> : planned ? <StatePill tone="info" label={t("Визит сегодня", "Bugun tashrif")} /> : null}
    </View>
  ) : null;

  if (!shop.photoUrl) return (
    <View onLayout={onNameLayout} style={{ gap: Spacing.md }}>
      <View style={{ flexDirection: "row", gap: Spacing.base }}>
        <PressableScale testID="shop-photo" onPress={onPhoto} disabled={sending} haptic="light" accessibilityLabel={shoot} style={{ width: 68, height: 68 }}>
          <ShopAvatar id={shop.id} name={shop.name} size={64} />
          <View style={{ position: "absolute", right: 0, bottom: 0, width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.elevated, borderWidth: 2, borderColor: colors.bg.primary }}>
            {sending ? <ActivityIndicator size="small" color={colors.accent.primary} /> : <Feather name="camera" size={13} color={colors.accent.primary} />}
          </View>
        </PressableScale>
        {words}
      </View>
      {pills}
    </View>
  );

  return (
    <View onLayout={onNameLayout} style={{ gap: Spacing.md }}>
      <View style={{ height: Math.min(Math.round(width * 0.56), 260), borderRadius: Radii.xl, borderCurve: "continuous", overflow: "hidden", backgroundColor: colors.bg.elevated }}>
        <SecureImage uri={shop.photoUrl} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
        <PressableScale testID="shop-photo" onPress={onPhoto} disabled={sending} haptic="light" accessibilityLabel={shoot} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          style={{ position: "absolute", right: Spacing.md, bottom: Spacing.md, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.card, ...soft(isDark).raisedSm }}>
          {sending ? <ActivityIndicator size="small" color={colors.accent.primary} /> : <Feather name="camera" size={19} color={colors.text.primary} />}
        </PressableScale>
      </View>
      {words}
      {pills}
    </View>
  );
}
