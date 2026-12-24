/** Строка в правке заказа: набрать количество, убрать, вернуть. */
import React from "react";
import { Text, TextInput, TouchableOpacity, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useLang, useT } from "../../i18n";
import { priceAt, type PriceTier } from "../../lib/price-tiers";
import { unitShort } from "../../lib/units";
import { formatMoney } from "../../store/branding";
import { useThemeStore } from "../../store/theme";
import { Radii, Typography, soft, type ThemeColors } from "../../theme";

export interface EditableItem {
  id: number;
  /** Товар — чтобы добавленную строку было чем отправить: сервер различает правку позиции (itemId) и вставку новой (productId). */
  productId: number;
  productName: string;
  productCode?: string;
  quantity: number;
  unitPrice: number;
  unit?: string;
  /** Строка добавлена здесь и на сервере ещё не существует. */
  isNew?: boolean;
  /** Ступени прайс-листа у добавленной строки — из каталога магазина. */
  tiers?: readonly PriceTier[] | null;
  newQuantity: number;
  /**
   * Набранное в поле, как есть.
   *
   * Держать только число нельзя: поле показывало String(newQuantity), и на
   * «12.» разбор давал NaN, то есть точка стиралась в тот же миг, когда её
   * набрали. Дробное количество ввести было невозможно в принципе.
   */
  qtyText: string;
}

/**
 * Цена единицы в строке правки — так же, как её назначит сервер.
 * Только показ: на сервер цена не уходит.
 *
 * Существующая позиция держит свою цену при любом количестве: сервер правку
 * количества не переоценивает (order-items.ts: updateItems). Новая строка
 * получает цену магазина ПРИ СВОЁМ количестве — ступень «от 10» включается,
 * как только набрано десять. Раньше окно показывало цену одной штуки, а
 * сервер ставил ступень: «Сумма» в окне и в заказе расходились.
 */
function priceOf(it: EditableItem): number {
  return it.isNew ? Number(priceAt(String(it.unitPrice), it.tiers, it.newQuantity)) : it.unitPrice;
}

export function OrderEditRow({ item, onType, onStep, onRemove, onRestore, colors }: {
  item: EditableItem;
  onType: (text: string) => void;
  onStep: (delta: number) => void;
  onRemove: () => void;
  onRestore: () => void;
  colors: ThemeColors;
}) {
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const lang = useLang();
  const unit = unitShort(item.unit, lang);
  const removed = !item.isNew && item.newQuantity === 0;
  const changed = item.isNew || item.newQuantity !== item.quantity;
  const step = { width: 44, height: 44, borderRadius: Radii.md, backgroundColor: colors.bg.elevated, alignItems: "center", justifyContent: "center" } as const;

  return (
    <View style={{
      backgroundColor: colors.bg.card, borderRadius: Radii.lg, ...(changed ? soft(isDark).raisedSm : soft(isDark).inset), padding: 14,
      // Убранное гаснет: строка на месте, но видно, что её больше нет в заказе.
      opacity: removed ? 0.45 : 1,
    }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
        <View style={{ flex: 1, marginRight: 10 }}>
          <Text style={{ color: colors.text.primary, fontSize: Typography.size.sm, fontFamily: Typography.fontMedium }} numberOfLines={2}>{item.productName}</Text>
          {item.productCode ? <Text style={{ color: colors.text.muted, fontSize: Typography.size.xs, marginTop: 2 }}>{item.productCode}</Text> : null}
          <Text style={{ color: colors.text.tertiary, fontSize: Typography.size.xs, marginTop: 4 }}>
            {item.isNew ? formatMoney(priceOf(item)) : `${item.quantity} ${unit} × ${formatMoney(priceOf(item))}`}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {changed ? (
            <View style={{ backgroundColor: colors.accent.primary + "15", paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radii.sm }}>
              <Text style={{ fontSize: Typography.size.xs, color: colors.accent.primary, fontFamily: Typography.fontSemibold }}>
                {item.isNew ? t("Добавлено", "Qo'shildi") : removed ? t("Убрано", "Olib tashlandi") : t("Изменено", "O'zgartirildi")}
              </Text>
            </View>
          ) : null}
          {/* Убранная строка не исчезает, а гаснет с кнопкой «вернуть»:
              пропади она совсем — нажавший мимо не понял бы, что произошло. */}
          <TouchableOpacity
            onPress={removed ? onRestore : onRemove}
            accessibilityRole="button"
            accessibilityLabel={removed ? t(`Вернуть ${item.productName}`, `${item.productName} ni qaytarish`) : t(`Убрать ${item.productName}`, `${item.productName} ni olib tashlash`)}
            hitSlop={8}
            style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
          >
            <Feather name={removed ? "rotate-ccw" : "trash-2"} size={16} color={removed ? colors.text.secondary : colors.status.danger} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <TouchableOpacity onPress={() => onStep(-1)} accessibilityRole="button" accessibilityLabel={t("Меньше", "Kamroq")} style={step}>
          <Feather name="minus" size={16} color={colors.text.primary} />
        </TouchableOpacity>
        <TextInput
          value={item.qtyText} onChangeText={onType} keyboardType="decimal-pad" selectTextOnFocus accessibilityLabel={item.productName}
          style={{
            flex: 1, minWidth: 0, height: 44, textAlign: "center",
            // Правленое количество отмечается заливкой, а не обводкой: поле
            // остаётся утопленным в холст, иначе оно перестало бы читаться как поле.
            backgroundColor: changed ? colors.accent.primary + "18" : colors.bg.input,
            borderRadius: Radii.md, ...soft(isDark).inset, paddingVertical: 0, paddingHorizontal: 10,
            color: colors.text.primary, fontSize: Typography.size.md, fontFamily: Typography.fontBold,
          }}
        />
        <TouchableOpacity onPress={() => onStep(1)} accessibilityRole="button" accessibilityLabel={t("Больше", "Ko'proq")} style={step}>
          <Feather name="plus" size={16} color={colors.text.primary} />
        </TouchableOpacity>
        <Text style={{ color: colors.text.muted, fontSize: Typography.size.sm, minWidth: 30 }}>{unit}</Text>
      </View>

      {changed ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border.subtle }}>
          <Text style={{ fontSize: Typography.size.xs, color: colors.text.muted }}>{item.isNew ? "" : t(`Было: ${item.quantity} ${unit}`, `Avval: ${item.quantity} ${unit}`)}</Text>
          <Text style={{ fontSize: Typography.size.xs, color: colors.text.muted }}>{t("Сумма", "Summa")}: {formatMoney(priceOf(item) * item.newQuantity)}</Text>
        </View>
      ) : null}
    </View>
  );
}
