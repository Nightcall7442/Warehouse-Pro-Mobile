/** Строка собранного заказа: сколько, почём, скидка и сумма. */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useLang, useT } from "../../../i18n";
import type { CartLine } from "../../../lib/cart";
import { linePrice, lineTotal, lineTotalBeforeDiscount } from "../../../lib/order-money";
import { dots } from "../../../lib/text";
import { formatQty, unitShort } from "../../../lib/units";
import { formatMoney } from "../../../store/branding";
import { useThemeColors } from "../../../store/theme";
import { Radii, Spacing, Typography } from "../../../theme";
import { PressableScale } from "../../Animated";
import { AmountControl } from "../../goods/AmountControl";
import { usePlaceWords } from "../../goods/goods-place";
import { ProductPic } from "../../kit/ProductPic";
import { useWell } from "../../kit/tone";
import { FitText } from "../../kit/FitText";

export const OrderLineCard = React.memo(function OrderLineCard({ line, photo, lastTime, onStep, onType, onDrop }: {
  line: CartLine; photo?: string | null; lastTime?: number;
  onStep: (id: number, up: boolean) => void;
  onType: (id: number, discount: boolean) => void;
  onDrop: (id: number) => void;
}) {
  const colors = useThemeColors();
  const well = useWell();
  const t = useT();
  const lang = useLang();
  const place = usePlaceWords();
  const { productId: id, name, available } = line;
  const unit = unitShort(line.unit, lang);
  const amount = Number(line.quantity) || 0;
  // Неизвестный остаток — не превышение: сравнивать не с чем.
  const over = available !== null && amount > available;
  const off = Number(line.discount) || 0;
  const small = { fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary } as const;
  return (
    <View testID={`order-line-${id}`} style={{ paddingLeft: Spacing.base, paddingRight: Spacing.base, paddingVertical: Spacing.md, gap: Spacing.sm }}>
      <View style={{ flexDirection: "row", gap: Spacing.md }}>
        <ProductPic photo={photo} size={48} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, lineHeight: 20, color: colors.text.primary }}>{name}</Text>
          <Text style={small}>{t(`${formatMoney(linePrice(line))} за ${unit}`, `${unit} — ${formatMoney(linePrice(line))}`)}</Text>
          <Text testID={`line-stock-${id}`} style={[small, over && { fontFamily: Typography.fontSemibold, color: colors.status.dangerInk }]}>
            {available === null ? t("Остаток уточняется", "Qoldiq aniqlanmoqda") : (over ? place.only : place.left)(`${formatQty(available)} ${unit}`)}
          </Text>
          {/* Столько же — подсказывать нечего. */}
          {lastTime && lastTime !== amount ? <Text testID={`line-last-time-${id}`} style={small}>{t(`В прошлый раз: ${formatQty(lastTime)} ${unit}`, `O'tgan safar: ${formatQty(lastTime)} ${unit}`)}</Text> : null}
        </View>
        <PressableScale testID={`line-drop-${id}`} onPress={() => onDrop(id)} accessibilityLabel={t(`Убрать: ${name}`, `Olib tashlash: ${name}`)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 8 }}
          style={{ width: 36, height: 36, marginTop: -6, marginRight: -8, alignItems: "center", justifyContent: "center" }}>
          <Feather name="x" size={18} color={colors.text.tertiary} />
        </PressableScale>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
        <AmountControl line compact id={id} name={name} value={amount} stock={available} onBump={d => onStep(id, d > 0)} onType={() => onType(id, false)} />
        {/* С машины продают по цене магазина: скидок там не дают. */}
        {place.van ? null : <PressableScale testID={`line-discount-${id}`} onPress={() => onType(id, true)} haptic="none" accessibilityLabel={off > 0 ? t(`${name}: скидка ${formatQty(off)} %`, `${name}: chegirma ${formatQty(off)} %`) : t(`${name}: дать скидку`, `${name}: chegirma berish`)}
          style={{ minWidth: 44, height: 44, paddingHorizontal: 9, borderRadius: Radii.md, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: off > 0 ? colors.status.successDim : well }}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.base, color: off > 0 ? colors.status.successInk : colors.text.secondary, fontVariant: ["tabular-nums"] }}>{off > 0 ? `−${formatQty(off)} %` : "%"}</Text>
        </PressableScale>}
        <View style={{ flex: 1, minWidth: 0, alignItems: "flex-end" }}>
          {off > 0 ? <Text numberOfLines={1} style={{ fontFamily: Typography.fontMedium, fontSize: 12, lineHeight: 15, color: colors.text.tertiary, textDecorationLine: "line-through", fontVariant: ["tabular-nums"] }}>{formatMoney(lineTotalBeforeDiscount(line))}</Text> : null}
          <FitText side="right" testID={`line-total-${id}`} accessibilityLabel={dots(name, formatMoney(lineTotal(line)))} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, lineHeight: 21, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{formatMoney(lineTotal(line))}</FitText>
        </View>
      </View>
    </View>
  );
});
