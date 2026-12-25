import React, { memo } from "react";
import { Text, TextInput, View, useWindowDimensions, type TextStyle } from "react-native";
import { useT } from "../../i18n";
import { afterKeyboard } from "../../lib/keyboard";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { PressableScale } from "../Animated";
import { GroupedCell } from "../kit/Group";
import { ProductPic } from "../kit/ProductPic";
import { useWell } from "../kit/tone";

const NAME_SIZE = Typography.size.base;

/** «1,5 л» — одним куском: на узком телефоне «л» оставалась одна на строке. */
const unbroken = (name: string) => name.replace(/(\d) (?=\p{L}{1,2}(?!\p{L}))/gu, "$1\u00A0");

/**
 * Сколько места нужно самому длинному слову названия. Не встаёт оно рядом с
 * кнопками (узкий телефон, крупный шрифт системы) — кнопки уходят строкой ниже,
 * а не слово рвётся посередине. Буква этого начертания — до 0,63 своей высоты.
 */
const wordRoom = (name: string, fontScale: number) => Math.min(200, Math.ceil(Math.max(...name.split(/\s+/).map(w => w.length)) * NAME_SIZE * 0.63 * fontScale));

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
export const ChecklistRow = memo(function ChecklistRow({ productId, productName, photo, first, last, present, price, promoNote, onMark, onPrice, onPromo }: {
  productId: number;
  productName: string;
  photo?: string | null;
  first: boolean;
  last: boolean;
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
  const well = useWell();
  const { fontScale } = useWindowDimensions();
  const t = useT();
  const answer = (value: boolean, label: string) => {
    const on = present === value;
    const [bg, ink] = !on ? [well, colors.text.secondary] : value ? [colors.status.successDim, colors.status.successInk] : [colors.status.dangerDim, colors.status.dangerInk];
    return (
      <PressableScale onPress={() => { if (value) onMark(productId, value); else afterKeyboard(() => onMark(productId, value)); }} haptic="selection" accessibilityLabel={`${label}: ${productName}`} accessibilityState={{ selected: on }}
        style={{ minWidth: 48, height: 44, paddingHorizontal: Spacing.sm, borderRadius: Radii.md, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: bg }}>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontFamily: on ? Typography.fontBold : Typography.fontSemibold, fontSize: Typography.size.base, color: ink }}>{label}</Text>
      </PressableScale>
    );
  };
  const field: TextStyle = {
    minWidth: 0, height: 44, paddingVertical: 0, paddingHorizontal: Spacing.md, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: colors.bg.input, ...soft(isDark).inset,
    fontFamily: Typography.fontMedium, fontSize: Typography.size.md, color: colors.text.primary,
  };
  return (
    <GroupedCell first={first} last={last}>
      <View style={{ gap: Spacing.sm, paddingHorizontal: Spacing.base, paddingVertical: 9 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10, rowGap: Spacing.sm }}>
          <ProductPic photo={photo} size={44} />
          <Text style={{ flex: 1, minWidth: wordRoom(productName, fontScale), fontFamily: Typography.fontSemibold, fontSize: NAME_SIZE, lineHeight: 19, color: colors.text.primary }}>{unbroken(productName)}</Text>
          <View style={{ flexDirection: "row", gap: 6, marginLeft: "auto" }}>
            {answer(true, t("Есть", "Bor"))}
            {answer(false, t("Нет", "Yo'q"))}
          </View>
        </View>
        {present ? (
          <View style={{ flexDirection: "row", gap: Spacing.sm }}>
            <TextInput value={price} onChangeText={v => onPrice(productId, v)} placeholder={t("Цена", "Narx")} placeholderTextColor={colors.text.tertiary} selectionColor={colors.accent.primary} maxFontSizeMultiplier={1.3} keyboardType="numeric"
              style={[field, { flex: 2, fontFamily: Typography.fontSemibold, fontVariant: ["tabular-nums"] }]} />
            <TextInput value={promoNote} onChangeText={v => onPromo(productId, v)} placeholder={t("Акция", "Aksiya")} placeholderTextColor={colors.text.tertiary} selectionColor={colors.accent.primary} maxFontSizeMultiplier={1.3}
              style={[field, { flex: 3 }]} />
          </View>
        ) : null}
      </View>
    </GroupedCell>
  );
});
