import React, { memo } from "react";
import { Text, TextInput, View } from "react-native";
import { useT } from "../../i18n";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { PressableScale } from "../Animated";

/**
 * Товар в чек-листе: три состояния, а не галочка.
 *
 * Одна галочка не отличала «нет на полке» от «ещё не смотрел», и «0 %» читался
 * как «ничего не заполнил», хотя мерчандайзер честно проверил всё и товара нет.
 * Ничего не выбрано — не проверено; повторное нажатие снимает выбор. Цена и
 * акция спрашиваются только у того, что есть на полке.
 *
 * memo: строка перерисовывается, только когда меняется её собственное. Раньше
 * каждая буква в поле «Цена» перерисовывала весь чек-лист, и на недорогом
 * телефоне ввод шёл по букве в секунду.
 */
export const ChecklistRow = memo(function ChecklistRow({ productId, productName, present, price, promoNote, onMark, onPrice, onPromo }: {
  productId: number;
  productName: string;
  /** true — есть, false — нет, undefined — не проверено. */
  present: boolean | undefined;
  price: string;
  promoNote: string;
  onMark: (productId: number, value: boolean) => void;
  onPrice: (productId: number, value: string) => void;
  onPromo: (productId: number, value: string) => void;
}) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const seg = (value: boolean, label: string, tone: string) => {
    const active = present === value;
    return (
      <PressableScale onPress={() => onMark(productId, value)} haptic="selection" accessibilityLabel={`${label}: ${productName}`} accessibilityState={{ selected: active }}>
        <View style={{ minWidth: 52, minHeight: 40, paddingHorizontal: 10, borderRadius: Radii.md, alignItems: "center", justifyContent: "center", backgroundColor: active ? tone : colors.bg.elevated, ...(active ? soft(isDark).raisedSm : soft(isDark).inset) }}>
          <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, color: active ? "#fff" : colors.text.secondary }}>{label}</Text>
        </View>
      </PressableScale>
    );
  };
  const field = { flex: 1, minHeight: 40, fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.primary, backgroundColor: colors.bg.elevated, borderRadius: Radii.sm, paddingHorizontal: 10 } as const;
  return (
    <View style={{ backgroundColor: colors.bg.card, paddingHorizontal: Spacing.lg }}>
      <View style={{ paddingVertical: 8, paddingHorizontal: 12, backgroundColor: present === undefined ? "transparent" : (present ? colors.status.successDim : colors.status.dangerDim), borderRadius: Radii.md, marginBottom: 4, gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: present === undefined ? colors.text.secondary : colors.text.primary }}>{productName}</Text>
          {seg(true, t("Есть", "Bor"), colors.status.success)}
          {seg(false, t("Нет", "Yo'q"), colors.status.danger)}
        </View>
        {present ? (
          <View style={{ flexDirection: "row", gap: 6 }}>
            <TextInput value={price} onChangeText={v => onPrice(productId, v)} placeholder={t("Цена", "Narx")} placeholderTextColor={colors.text.muted} keyboardType="numeric" style={[field, { textAlign: "right" }]} />
            <TextInput value={promoNote} onChangeText={v => onPromo(productId, v)} placeholder={t("Акция", "Aksiya")} placeholderTextColor={colors.text.muted} style={field} />
          </View>
        ) : null}
      </View>
    </View>
  );
});
