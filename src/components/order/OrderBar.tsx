/** Плашка набранного: сколько, на сколько и одна дорога дальше. Внизу каталога, сканера и выбора товаров. */
import React, { useEffect, useState } from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useT } from "../../i18n";
import { plural } from "../../lib/plural";
import { formatMoney } from "../../store/branding";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { FadeInItem, PressableScale } from "../Animated";
import { usePlaceWords } from "../goods/goods-place";
import { MiniButton } from "../kit/MiniButton";
import { FitText } from "../kit/FitText";

/** Выезжает под палец, и быстрое второе «+» попадало в «Далее» — уводило с шага. Первый миг она не нажимается. */
const STILL_MS = 400;

export function OrderBar({ count, total, action, onAction, onClear, testID, actionID, style }: {
  count: number;
  /** null — ещё считают: прежнюю сумму за новую не выдаём. */
  total: number | null;
  action: string; onAction: () => void;
  onClear?: () => void;
  testID?: string; actionID?: string; style?: StyleProp<ViewStyle>;
}) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const place = usePlaceWords();
  const [firm, setFirm] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setFirm(true), STILL_MS); return () => clearTimeout(timer); }, []);
  const goods = t(`${count} ${plural(count, "товар", "товара", "товаров")}`, `${count} ta tovar`);
  const sum = total === null ? "…" : formatMoney(total);
  // В светлой теме плашка тёмная: белая на белых карточках терялась.
  const [bg, ink, quiet] = isDark ? [colors.bg.elevated, colors.text.primary, colors.text.secondary] : [colors.text.primary, colors.bg.card, colors.border.strong];
  return (
    <FadeInItem style={style} pointerEvents={firm ? "auto" : "box-only"}>
      <View testID={testID} style={{ flexDirection: "row", alignItems: "center", gap: Spacing.xs, minHeight: 64, paddingLeft: Spacing.base, paddingRight: 10, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: bg, boxShadow: isDark ? "0 8px 24px rgba(0,0,0,0.45)" : "0 8px 24px rgba(19,32,30,0.28)" }}>
        <View accessible accessibilityLabel={`${place.taken(goods)}, ${sum}`} style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: quiet }} numberOfLines={1}>{goods}</Text>
          <FitText style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, lineHeight: 23, color: ink, fontVariant: ["tabular-nums"] }}>{sum}</FitText>
        </View>
        {onClear ? (
          <PressableScale accessibilityLabel={t("Очистить корзину", "Savatni tozalash")} onPress={onClear} hitSlop={{ top: 4, bottom: 4, left: 4, right: 0 }} style={{ width: 40, height: 44, alignItems: "center", justifyContent: "center" }}>
            <Feather name="x" size={18} color={quiet} />
          </PressableScale>
        ) : null}
        <MiniButton testID={actionID} tone="solid" height={46} label={action} style={{ paddingHorizontal: Spacing.lg }} onPress={onAction} />
      </View>
    </FadeInItem>
  );
}
