/**
 * «В заказ» → «− 12 +».
 *
 * Высота одна в обоих видах, поэтому карточка под пальцем не прыгает. Нажатие
 * на само число открывает набор: сорок ящиков плюсом не набирают.
 */
import React, { use, useEffect, useRef } from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useT } from "../../i18n";
import { qty } from "../../lib/format";
import { useThemeColors } from "../../store/theme";
import { Radii, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { MiniButton } from "../kit/MiniButton";
import { usePlaceWords } from "./goods-place";
import { FitText } from "../kit/FitText";
import { KeepInSight } from "./keep-in-sight";

const AMOUNT_HEIGHT = 44;

export function AmountControl({ id, name, value, stock, compact, line, onBump, onType }: {
  id: number;
  /** Для чтения вслух: «Больше: Вода 0,5». */
  name: string;
  value: number;
  /** null — остаток неизвестен и набору не мешает. */
  stock: number | null;
  /** В строке списка: вместо кнопки с подписью — один плюс. */
  compact?: boolean;
  /**
   * Строка уже собранного заказа: «−» не уводит ниже единицы — у строки может
   * стоять скидка, и промахом её терять нельзя, убирает крестик.
   */
  line?: boolean;
  onBump: (delta: number) => void;
  onType: () => void;
}) {
  const colors = useThemeColors();
  const t = useT();
  const place = usePlaceWords();
  const box = useRef<View>(null);
  const keep = use(KeepInSight);
  const pressed = useRef(false);
  const bump = (delta: number) => { pressed.current = true; onBump(delta); };
  // Когда новое число уже на экране, а не по часам от нажатия: телефон послабее рисует «− 1 +» дольше любого запаса.
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    keep(box);
  }, [value, keep]);

  if (value <= 0 && !line) {
    if (stock !== null && stock <= 0) {
      return compact ? null : (
        <View style={{ height: AMOUNT_HEIGHT, alignItems: "center", justifyContent: "center" }}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.tertiary }}>{place.none}</Text>
        </View>
      );
    }
    return (
      <MiniButton testID={`add-${id}`} tone={compact ? "brand" : "quiet"} icon="plus" height={AMOUNT_HEIGHT} label={compact ? undefined : place.add}
        accessibilityLabel={`${place.add}: ${name}`} onPress={() => bump(1)} />
    );
  }

  const full = stock !== null && value >= stock;
  const tag = line ? "line" : "stepper";
  const step = (icon: "minus" | "plus", label: string, delta: number, off: boolean) => (
    <PressableScale testID={`${tag}-${icon}-${id}`} onPress={() => bump(delta)} disabled={off} accessibilityLabel={`${label}: ${name}`} hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
      style={{ width: AMOUNT_HEIGHT, height: AMOUNT_HEIGHT, alignItems: "center", justifyContent: "center", opacity: off ? 0.35 : 1 }}>
      <Feather name={icon} size={18} color={colors.accent.primary} />
    </PressableScale>
  );
  return (
    <View ref={box} testID={`${tag}-${id}`} style={{ flexDirection: "row", alignItems: "center", height: AMOUNT_HEIGHT, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: colors.brand.primaryDim }}>
      {step("minus", t("Меньше", "Kamroq"), -1, line === true && value <= 1)}
      <PressableScale testID={line ? `line-amount-${id}` : `amount-${id}`} onPress={onType} haptic="none" accessibilityLabel={t(`${name}: ${qty(value)}. Набрать число`, `${name}: ${qty(value)}. Sonini yozish`)} hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
        style={{ flexGrow: compact ? 0 : 1, flexShrink: 1, minWidth: 30, height: AMOUNT_HEIGHT, alignItems: "center", justifyContent: "center" }}>
        <FitText accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.2} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.accent.primary, fontVariant: ["tabular-nums"] }}>{qty(value)}</FitText>
      </PressableScale>
      {step("plus", t("Больше", "Ko'proq"), 1, full)}
    </View>
  );
}
