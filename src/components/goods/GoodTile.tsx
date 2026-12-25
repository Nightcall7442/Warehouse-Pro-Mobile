/**
 * Товар плиткой: фото, название, цена с остатком и набор.
 *
 * На фото — только бирка состояния: слова поверх упаковки мешали её узнать.
 * Название — до трёх строк: объём и вес стоят в самом конце, и обрезанные
 * «Молоко 3,2% …» 0,5 и 1 литр не различить. Набор прижат к низу — кнопки в
 * ряду стоят на одной линии, какой бы длины ни были названия.
 */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { Product } from "../../api";
import { useT } from "../../i18n";
import { formatQty } from "../../lib/units";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { PressableScale } from "../Animated";
import { Money } from "../kit/Money";
import { useWell } from "../kit/tone";
import { SecureImage } from "../SecureImage";
import { AmountControl } from "./AmountControl";
import { useGoodWords } from "./good-words";

export interface GoodProps {
  product: Product;
  /** Сколько уже в заказе — 0, если нет. */
  value: number;
  /** Сколько магазин брал обычно; нет — не сказано ничего. */
  lastTime?: number;
  /** Чьи метки: каталога или заказа. */
  tag: string;
  onOpen: (product: Product) => void;
  onBump: (product: Product, delta: number) => void;
  onType: (product: Product) => void;
}

const PAD = 10;

export const GoodTile = React.memo(function GoodTile({ product, value, lastTime, tag, width, onOpen, onBump, onType }: GoodProps & { width: number }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const well = useWell();
  const t = useT();
  const w = useGoodWords(product, value);
  const { id, name } = product;
  const small = { fontFamily: Typography.fontMedium, fontSize: 12.5, lineHeight: 17, color: colors.text.secondary } as const;
  return (
    <View style={{ width, padding: PAD, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: colors.bg.card, ...soft(isDark).raisedSm }}>
      <PressableScale onPress={() => onOpen(product)} scaleTo={0.98} haptic="none" hitSlop={{ top: PAD, bottom: 0, left: PAD, right: PAD }} accessibilityLabel={name} style={{ flexGrow: 1 }}>
        <View testID={`${tag}-thumb-${id}`} style={{ height: Math.round((width - PAD * 2) * 0.8), borderRadius: Radii.md, borderCurve: "continuous", overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: well }}>
          <View collapsable={false} style={{ width: "100%", height: "100%", alignItems: "center", justifyContent: "center", opacity: w.has ? 1 : 0.45 }}>
            {product.photoUrl
              ? <SecureImage uri={product.photoUrl} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
              : <Feather name="package" size={32} color={colors.text.tertiary} />}
          </View>
          {w.state ? (
            <View testID={w.until ? `${tag}-sell-first-${id}` : undefined} style={{ position: "absolute", top: 6, left: 6, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radii.full, backgroundColor: colors.bg.card }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: !w.has ? colors.status.danger : w.until ? colors.status.warning : colors.status.success }} />
              <Text maxFontSizeMultiplier={1.1} style={{ fontFamily: Typography.fontSemibold, fontSize: 11, lineHeight: 15, color: colors.text.primary }}>{w.state}</Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={3} style={{ minHeight: 38, marginTop: Spacing.sm, fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, lineHeight: 19, color: w.has ? colors.text.primary : colors.text.secondary }}>{name}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: 6, marginTop: Spacing.xs }}>
          <Money value={w.price} size={16} unitSize={12} color={colors.text.primary} unitColor={colors.text.tertiary} style={{ flexShrink: 1 }} />
          {w.has ? <Text testID={`${tag}-stock-${id}`} style={small}>{w.left}</Text> : null}
        </View>
        {w.until ? (
          <Text testID={`${tag}-markdown-${id}`} numberOfLines={2} style={[small, { color: colors.text.tertiary }]}>
            {w.was ? <><Text testID={`${tag}-was-${id}`} style={{ textDecorationLine: "line-through" }}>{w.was}</Text>{" · "}</> : null}{w.until}
          </Text>
        ) : null}
        {lastTime ? <Text testID={`last-time-${id}`} numberOfLines={1} style={small}>{t(`в прошлый раз: ${formatQty(lastTime)} ${w.unit}`, `o'tgan safar: ${formatQty(lastTime)} ${w.unit}`)}</Text> : null}
      </PressableScale>
      <View style={{ marginTop: Spacing.sm }}>
        <AmountControl id={id} name={name} value={value} stock={w.stock} onBump={d => onBump(product, d)} onType={() => onType(product)} />
      </View>
    </View>
  );
});
