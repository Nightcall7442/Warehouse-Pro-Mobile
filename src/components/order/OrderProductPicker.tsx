/** Какой товар добавить в заказ: поиск и весь каталог магазина, а не первые тридцать строк. */
import React, { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useT } from "../../i18n";
import type { PriceTier } from "../../lib/price-tiers";
import { dots } from "../../lib/text";
import { formatQty } from "../../lib/units";
import { formatMoney } from "../../store/branding";
import { useThemeStore } from "../../store/theme";
import { Radii, Sizes, Spacing, Typography, soft, type ThemeColors } from "../../theme";
import { MiniButton } from "../kit/MiniButton";

/** Товар каталога для добавления: цена при одной штуке и ступени магазина. */
export type CatalogProduct = {
  id: number; name: string; code?: string; barcode?: string | null; unit?: string;
  unitPrice?: number | string; available?: number | string | null; tiers?: readonly PriceTier[] | null;
};

export function OrderProductPicker({ catalog, failed, onRetry, onPick, colors }: {
  /** undefined — ещё грузится. */
  catalog?: CatalogProduct[];
  failed?: boolean;
  onRetry?: () => void;
  onPick: (p: CatalogProduct) => void;
  colors: ThemeColors;
}) {
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const [search, setSearch] = useState("");
  const found = useMemo(() => {
    const words = search.trim().toLowerCase();
    if (!words) return catalog ?? [];
    return (catalog ?? []).filter(p => [p.name, p.code, p.barcode].some(v => (v ?? "").toLowerCase().includes(words)));
  }, [catalog, search]);
  const say = { color: colors.text.tertiary, fontSize: Typography.size.sm, fontFamily: Typography.fontRegular, textAlign: "center", paddingVertical: Spacing.lg } as const;

  return (
    <View style={{ flex: 1, paddingHorizontal: Spacing.lg }}>
      <TextInput
        value={search} onChangeText={setSearch} autoFocus testID="order-pick-search"
        placeholder={t("Название или код товара", "Mahsulot nomi yoki kodi")} placeholderTextColor={colors.text.muted}
        style={{ backgroundColor: colors.bg.card, borderRadius: Radii.md, ...soft(isDark).inset, padding: Spacing.base, color: colors.text.primary, fontSize: Typography.size.base, marginBottom: Spacing.sm }}
      />
      {failed ? (
        <View style={{ alignItems: "center", paddingBottom: Spacing.lg }}>
          <Text style={say}>{t("Каталог не загрузился. Проверьте связь.", "Katalog yuklanmadi. Aloqani tekshiring.")}</Text>
          {onRetry ? <MiniButton icon="refresh-cw" label={t("Повторить", "Qayta urinish")} onPress={onRetry} /> : null}
        </View>
      ) : !catalog ? (
        <ActivityIndicator size="small" color={colors.accent.primary} style={{ marginTop: Spacing.lg }} />
      ) : (
        <FlatList
          data={found} keyExtractor={p => String(p.id)} style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} initialNumToRender={12}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          ListEmptyComponent={<Text style={say}>{t("Ничего не нашлось", "Hech narsa topilmadi")}</Text>}
          renderItem={({ item: p }) => (
            <TouchableOpacity onPress={() => onPick(p)} accessibilityRole="button" style={{ backgroundColor: colors.bg.card, borderRadius: Radii.md, padding: 12, minHeight: Sizes.touchTarget, justifyContent: "center" }}>
              <Text style={{ color: colors.text.primary, fontSize: Typography.size.sm, fontFamily: Typography.fontMedium }} numberOfLines={2}>{p.name}</Text>
              <Text style={{ color: colors.text.muted, fontSize: Typography.size.xs, marginTop: 2 }}>
                {dots(p.code, formatMoney(Number(p.unitPrice ?? 0)), p.available == null ? null : t(`есть ${formatQty(p.available)}`, `${formatQty(p.available)} bor`))}
              </Text>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}
