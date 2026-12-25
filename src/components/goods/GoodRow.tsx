/**
 * Товар строкой: вдвое больше на экране — для тех, кто знает каталог наизусть.
 *
 * Набор стоит под названием, а не рядом с ним: «+» превращается в «− 1 +», и
 * рядом название сжималось бы до трёх строк, а список прыгал под пальцем.
 */
import React from "react";
import { Text, View } from "react-native";
import { useT } from "../../i18n";
import { formatQty } from "../../lib/units";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { PressableRow } from "../Animated";
import { Money } from "../kit/Money";
import { ProductPic } from "../kit/ProductPic";
import { AmountControl } from "./AmountControl";
import { useGoodWords } from "./good-words";
import { inPhrase, usePlaceWords } from "./goods-place";
import type { GoodProps } from "./GoodTile";

/** Место под «− 120 +» справа от цены — занято всегда, есть товар в заказе или нет. */
const CONTROL = 132;

export const GoodRow = React.memo(function GoodRow({ product, value, lastTime, tag, onOpen, onBump, onType }: GoodProps) {
  const colors = useThemeColors();
  const t = useT();
  const w = useGoodWords(product, value);
  const place = usePlaceWords();
  const { id, name } = product;
  const small = { fontFamily: Typography.fontMedium, fontSize: 12.5, lineHeight: 17, color: colors.text.secondary } as const;
  return (
    <View>
      <PressableRow onPress={() => onOpen(product)} accessibilityLabel={name} style={{ flexDirection: "row", gap: Spacing.md, paddingHorizontal: Spacing.md, paddingVertical: 10 }}>
        <View collapsable={false} testID={`${tag}-thumb-${id}`} style={{ opacity: w.has ? 1 : 0.45 }}><ProductPic photo={product.photoUrl} size={60} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={3} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, lineHeight: 19, color: w.has ? colors.text.primary : colors.text.secondary }}>{name}</Text>
          {w.until ? <Text testID={`${tag}-sell-first-${id}`} numberOfLines={2} style={[small, { color: colors.status.warningInk }]}>{w.state} {w.until}</Text> : null}
          {lastTime ? <Text testID={`last-time-${id}`} numberOfLines={1} style={small}>{t(`в прошлый раз: ${formatQty(lastTime)} ${w.unit}`, `o'tgan safar: ${formatQty(lastTime)} ${w.unit}`)}</Text> : null}
          <View style={{ minHeight: 44, justifyContent: "center", paddingRight: CONTROL }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 6 }}>
              <Money value={w.price} size={15} unitSize={12} color={colors.text.primary} unitColor={colors.text.tertiary} />
              {w.was ? <Text testID={`${tag}-was-${id}`} style={[small, { color: colors.text.tertiary, textDecorationLine: "line-through" }]}>{w.was}</Text> : null}
            </View>
            <Text testID={`${tag}-stock-${id}`} style={[small, w.has ? null : { color: colors.status.dangerInk }]}>{w.has ? w.left : inPhrase(place.none)}</Text>
          </View>
        </View>
      </PressableRow>
      <View style={{ position: "absolute", right: Spacing.md, bottom: 10 }}>
        <AmountControl compact id={id} name={name} value={value} stock={w.stock} onBump={d => onBump(product, d)} onType={() => onType(product)} />
      </View>
    </View>
  );
});
