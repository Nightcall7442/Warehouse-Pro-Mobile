/** Фото витрины в анкете нового магазина: место под снимок, сам снимок и как он грузится. */
import React from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useT } from "../../i18n";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { PressableScale } from "../Animated";
import { IconTile } from "../kit/Group";

export function ShopPhotoField({ photo, onPick, onClear }: { photo: { uri: string; loading: boolean } | null; onPick: () => void; onClear: () => void }) {
  const t = useT();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  if (!photo) return (
    <PressableScale testID="shop-photo" onPress={onPick} haptic="light"
      style={{ flexDirection: "row", alignItems: "center", gap: Spacing.base, padding: Spacing.lg, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: colors.bg.card, ...soft(isDark).raised }}>
      <IconTile icon="camera" size={52} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: Typography.fontSemibold, fontSize: 16, lineHeight: 22, color: colors.text.primary }}>{t("Добавить фото", "Rasm qo'shish")}</Text>
        <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{t("По витрине курьер узнает магазин", "Vitrina bo'yicha kuryer do'konni taniydi")}</Text>
      </View>
      <Feather name="chevron-right" size={18} color={colors.text.tertiary} />
    </PressableScale>
  );
  const round = { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.card, ...soft(isDark).raisedSm } as const;
  return (
    <View style={{ height: 190, borderRadius: Radii.xl, borderCurve: "continuous", overflow: "hidden", backgroundColor: colors.bg.elevated }}>
      <Image source={{ uri: photo.uri }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
      {photo.loading ? (
        <View testID="photo-loading" style={{ position: "absolute", left: Spacing.md, bottom: Spacing.md, flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingHorizontal: 12, minHeight: 36, borderRadius: Radii.full, backgroundColor: colors.bg.card }}>
          <ActivityIndicator size="small" color={colors.accent.primary} />
          <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.primary }}>{t("Фото загружается…", "Rasm yuklanmoqda…")}</Text>
        </View>
      ) : null}
      <View style={{ position: "absolute", right: Spacing.md, bottom: Spacing.md, flexDirection: "row", gap: Spacing.md }}>
        <PressableScale testID="shop-photo-clear" onPress={onClear} haptic="light" accessibilityLabel={t("Удалить фото", "Rasmni o'chirish")} style={round}><Feather name="trash-2" size={18} color={colors.status.dangerInk} /></PressableScale>
        <PressableScale testID="shop-photo" onPress={onPick} haptic="light" accessibilityLabel={t("Переснять фото", "Rasmni qayta olish")} style={round}><Feather name="camera" size={19} color={colors.text.primary} /></PressableScale>
      </View>
    </View>
  );
}
