/** Строка заказа в правке: сколько было, сколько станет. Убранная остаётся на месте — её можно вернуть. */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { Product } from "../../../api";
import { useLang, useT } from "../../../i18n";
import { parseStock } from "../../../lib/cart";
import { editLineTotal, type EditLine } from "../../../lib/order-edit";
import { priceAt } from "../../../lib/price-tiers";
import { dots } from "../../../lib/text";
import { formatQty, unitShort } from "../../../lib/units";
import { formatMoney } from "../../../store/branding";
import { useThemeColors } from "../../../store/theme";
import { Spacing, Typography } from "../../../theme";
import { PressableScale } from "../../Animated";
import { AmountControl } from "../../goods/AmountControl";
import { MiniButton } from "../../kit/MiniButton";
import { ProductPic } from "../../kit/ProductPic";

export function EditLineCard({ line, product, onStep, onType, onDrop, onReturn }: {
  line: EditLine;
  /** Тот же товар со свежим остатком. */
  product: Product;
  onStep: (delta: number) => void;
  onType: () => void; onDrop: () => void; onReturn: () => void;
}) {
  const colors = useThemeColors();
  const t = useT();
  const lang = useLang();
  const { amount, was } = line;
  const { id, name } = line.product;
  const unit = unitShort(line.product.unit, lang);
  const stock = parseStock(product.available);
  const over = stock !== null && amount > was && amount > stock;
  const gone = amount <= 0;
  const small = { fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary } as const;
  const mark = (text: string, color: string) => <Text testID={`edit-mark-${id}`} style={[small, { fontFamily: Typography.fontSemibold, color }]}>{text}</Text>;
  const before = t(`было ${formatQty(was)} ${unit}`, `edi ${formatQty(was)} ${unit}`);
  return (
    <View testID={`edit-line-${id}`} style={{ paddingHorizontal: Spacing.base, paddingVertical: Spacing.md, gap: Spacing.sm }}>
      <View style={{ flexDirection: "row", gap: Spacing.md }}>
        <View collapsable={false} style={{ opacity: gone ? 0.45 : 1 }}><ProductPic photo={product.photoUrl ?? line.product.photoUrl} size={48} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, lineHeight: 20, color: gone ? colors.text.tertiary : colors.text.primary, textDecorationLine: gone ? "line-through" : "none" }}>{name}</Text>
          {gone ? mark(dots(t("Убрано", "Olib tashlandi"), before), colors.status.dangerInk) : <>
            <Text style={small}>{t(`${formatMoney(priceAt(line.product.unitPrice, line.product.tiers, amount))} за ${unit}`, `${unit} — ${formatMoney(priceAt(line.product.unitPrice, line.product.tiers, amount))}`)}</Text>
            {over ? <Text style={[small, { fontFamily: Typography.fontSemibold, color: colors.status.dangerInk }]}>{t(`На складе только ${formatQty(stock)} ${unit}`, `Omborda faqat ${formatQty(stock)} ${unit}`)}</Text> : null}
            {line.itemId === undefined ? mark(t("Добавлено", "Qo'shildi"), colors.status.successInk) : amount !== was ? mark(dots(t("Изменено", "O'zgartirildi"), before), colors.status.warningInk) : null}
          </>}
        </View>
        {gone ? (
          <MiniButton testID={`edit-return-${id}`} height={40} label={t("Вернуть", "Qaytarish")} accessibilityLabel={t(`Вернуть ${name}`, `${name}ni qaytarish`)} onPress={onReturn} />
        ) : (
          <PressableScale testID={`edit-drop-${id}`} onPress={onDrop} accessibilityLabel={t(`Убрать ${name}`, `${name}ni olib tashlash`)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 8 }}
            style={{ width: 36, height: 36, marginTop: -6, marginRight: -8, alignItems: "center", justifyContent: "center" }}>
            <Feather name="x" size={18} color={colors.text.tertiary} />
          </PressableScale>
        )}
      </View>
      {gone ? null : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
          <AmountControl line compact id={id} name={name} value={amount} stock={stock} onBump={onStep} onType={onType} />
          <Text testID={`edit-total-${id}`} accessibilityLabel={dots(name, formatMoney(editLineTotal(line)))} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ flex: 1, minWidth: 0, textAlign: "right", fontFamily: Typography.fontBold, fontSize: Typography.size.md, lineHeight: 21, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{formatMoney(editLineTotal(line))}</Text>
        </View>
      )}
    </View>
  );
}
