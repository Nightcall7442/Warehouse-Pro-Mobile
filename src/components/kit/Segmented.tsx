/**
 * Переключатель «или — или» и отбор чипами.
 *
 * У переключателя подушка переезжает под выбранное: видно, что это один
 * выбор из нескольких, а не ряд отдельных кнопок. На каждой смене — короткий
 * щелчок в руку, как у системного. Ширина — по слову: в равных долях от
 * «Перечисления» рядом с «Картой» оставалось «Перечислен…».
 */
import React, { useEffect, useRef, useState } from "react";
import { ScrollView, Text, View, type LayoutRectangle } from "react-native";
import Animated from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { CSS_EASE_OUT, SMALL_MS } from "../../lib/motion";
import { useBox } from "../../hooks/useBox";
import { PressableScale } from "../Animated";
import { BoxView } from "./BoxView";

const GAP = 3;

/** Где стоит каждый из ряда и какой он ширины. */
type Boxes = Readonly<Record<string, { x: number; width: number }>>;
const measured = (key: string, { x, width }: LayoutRectangle) => (was: Boxes): Boxes =>
  was[key]?.x === x && was[key]?.width === width ? was : { ...was, [key]: { x, width } };

export function Segmented<K extends string>({ items, value, onChange, label, testID }: {
  items: readonly { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  /** Что выбирают — для чтения вслух. */
  label?: string;
  testID?: string;
}) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const [boxes, setBoxes] = useState<Boxes>({});
  const at = boxes[value];

  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ flexDirection: "row", padding: GAP, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: isDark ? "rgba(255,255,255,0.05)" : "rgba(14,79,73,0.07)" }}
    >
      {at ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute", top: GAP, bottom: GAP, left: 0, width: at.width, borderRadius: Radii.md - GAP, borderCurve: "continuous",
            backgroundColor: isDark ? colors.border.strong : colors.bg.card,
            boxShadow: isDark ? undefined : "0 1px 3px rgba(14,79,73,0.16)",
            transform: [{ translateX: at.x }],
            transitionProperty: ["transform", "width"], transitionDuration: SMALL_MS, transitionTimingFunction: CSS_EASE_OUT,
          }}
        />
      ) : null}
      {items.map(item => {
        const on = item.key === value;
        return (
          <BoxView key={item.key} style={{ flexGrow: 1, flexShrink: 1 }} onBox={box => setBoxes(measured(item.key, box))}>
            <PressableScale onPress={() => { if (!on) onChange(item.key); }} haptic={on ? "none" : "selection"} accessibilityRole="radio" accessibilityState={{ checked: on }}
              hitSlop={{ top: 5, bottom: 5, left: 0, right: 0 }} style={{ minHeight: 36, alignItems: "center", justifyContent: "center", paddingHorizontal: Spacing.sm }}>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontFamily: on ? Typography.fontBold : Typography.fontMedium, fontSize: Typography.size.base, color: on ? colors.text.primary : colors.text.secondary }}>{item.label}</Text>
            </PressableScale>
          </BoxView>
        );
      })}
    </View>
  );
}

export interface FilterChip<K extends string> { key: K; label: string; count?: number; color?: string; icon?: keyof typeof Feather.glyphMap }

/**
 * Отбор: чипы в один ряд, лишнее уезжает вбок.
 *
 * Выбранный — всегда на виду, посередине. С главной открывали «Доставлено», в
 * ряду были видны «Все» и «Новые», и непонятно было, что именно показано.
 */
export function FilterChips<K extends string>({ items, value, onChange, home, testID }: {
  items: readonly FilterChip<K>[]; value: K; onChange: (key: K) => void;
  /** Куда вернуться, если нажали уже выбранный чип: отбор снимают там же, где ставили. */
  home?: K;
  testID?: string;
}) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const row = useRef<ScrollView>(null);
  const placed = useRef(false);
  const [wide, setWide] = useState(0);
  const [boxes, setBoxes] = useState<Boxes>({});
  const onLayout = useBox(row, box => setWide(box.width));
  const at = boxes[value];
  useEffect(() => {
    if (!at || !wide) return;
    // За край ряда система не пустит сама. В первый раз — сразу на месте: езда при открытии ничего не объясняет.
    row.current?.scrollTo({ x: Math.max(0, at.x + at.width / 2 - wide / 2), animated: placed.current });
    placed.current = true;
  }, [at, wide]);
  return (
    <ScrollView
      ref={row} onLayout={onLayout}
      testID={testID} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: 2, paddingBottom: 10 }}
    >
      {items.map(item => {
        const on = item.key === value;
        const ink = on ? colors.brand.ink : colors.text.primary;
        const next = on ? home ?? value : item.key;
        return (
          <BoxView key={item.key} onBox={box => setBoxes(measured(item.key, box))}>
            <PressableScale testID={testID && `${testID}-${item.key}`} onPress={() => { if (next !== value) onChange(next); }} haptic={next === value ? "none" : "selection"} accessibilityRole="radio" accessibilityState={{ checked: on }}
              hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
              style={{
                minHeight: 36, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, borderRadius: Radii.full,
                backgroundColor: on ? colors.brand.primary : colors.bg.card, ...(on ? null : soft(isDark).raisedSm),
              }}>
              {item.icon ? <Feather name={item.icon} size={14} color={on ? ink : colors.accent.primary} /> : null}
              {item.color && !on ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: item.color }} /> : null}
              <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: ink }}>{item.label}</Text>
              {item.count !== undefined ? <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: on ? ink : colors.text.tertiary, fontVariant: ["tabular-nums"] }}>{item.count}</Text> : null}
            </PressableScale>
          </BoxView>
        );
      })}
    </ScrollView>
  );
}
