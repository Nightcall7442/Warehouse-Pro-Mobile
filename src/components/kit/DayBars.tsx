/**
 * Дни столбиками: какой день сколько принёс.
 *
 * Раньше здесь была кривая без подписей: ни дня, ни суммы — рисунок ради
 * рисунка, да ещё шириной 320 точек на экране уже него. Теперь столбик можно
 * нажать, а по графику — провести пальцем: выбранный день идёт за ним и
 * отдаёт щелчком в руку. Сумму дня показывает карточка над графиком.
 */
import React, { useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated, { useReducedMotion, useSharedValue } from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import { useThemeColors } from "../../store/theme";
import { Typography } from "../../theme";
import { CSS_EASE_OUT } from "../../lib/motion";
import { haptic } from "../../lib/haptics";
import { useBox } from "../../hooks/useBox";

const HEIGHT = 96;
const GROW = { from: { transform: [{ translateY: HEIGHT }] } };

export interface DayBar { key: string; tick: string; full: string; value: number }

function dayUnder(x: number, width: number, count: number): number {
  "worklet";
  return Math.max(0, Math.min(count - 1, Math.floor((x / Math.max(1, width)) * count)));
}

export function DayBars({ days, selected, onSelect, label }: {
  days: readonly DayBar[];
  /** Выбранный день; -1 — показан весь период. */
  selected: number;
  onSelect: (index: number) => void;
  label: string;
}) {
  const colors = useThemeColors();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const chart = useRef<View>(null);
  const onLayout = useBox(chart, box => setWidth(box.width));
  const under = useSharedValue(-1);

  const n = days.length;
  const few = n <= 8;
  const top = Math.max(1, ...days.map(d => d.value));
  const slide = (i: number) => { haptic("selection"); onSelect(i); };
  const tap = (i: number) => { haptic("selection"); onSelect(i === selected ? -1 : i); };

  const drag = Gesture.Pan()
    // Вбок — выбирать день, вверх-вниз — листать экран.
    .activeOffsetX([-6, 6]).failOffsetY([-10, 10])
    .onStart(e => { const i = dayUnder(e.x, width, n); under.set(i); scheduleOnRN(slide, i); })
    .onUpdate(e => { const i = dayUnder(e.x, width, n); if (i !== under.get()) { under.set(i); scheduleOnRN(slide, i); } });
  const touch = Gesture.Tap().maxDuration(300).onEnd(e => { scheduleOnRN(tap, dayUnder(e.x, width, n)); });

  const chosen = selected >= 0 ? days[selected] : undefined;
  return (
    <GestureDetector gesture={Gesture.Race(drag, touch)}>
      <View
        ref={chart} onLayout={onLayout}
        accessible accessibilityRole="adjustable" accessibilityLabel={label}
        accessibilityValue={{ text: chosen ? `${chosen.full}: ${chosen.value.toLocaleString("ru")}` : "" }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={e => onSelect(Math.max(0, Math.min(n - 1, (selected < 0 ? n : selected) + (e.nativeEvent.actionName === "increment" ? 1 : -1))))}
      >
        <View style={{ height: HEIGHT, flexDirection: "row", gap: few ? 8 : 2, overflow: "hidden" }}>
          {days.map((d, i) => {
            const some = d.value > 0;
            const h = some ? Math.max(6, Math.round((d.value / top) * HEIGHT)) : 3;
            return (
              <View key={d.key} style={{ flex: 1, alignItems: "center" }}>
                <Animated.View style={{
                  width: "100%", maxWidth: 32, height: HEIGHT, borderTopLeftRadius: few ? 6 : 3, borderTopRightRadius: few ? 6 : 3,
                  backgroundColor: some ? colors.accent.primary : colors.border.strong,
                  opacity: selected < 0 || selected === i || !some ? 1 : 0.32,
                  transform: [{ translateY: HEIGHT - h }],
                  // Вырастают один раз, при первом показе; дальше столбик переезжает на новую высоту сам.
                  animationName: GROW, animationDuration: reduced ? 0 : 380, animationTimingFunction: CSS_EASE_OUT,
                  transitionProperty: ["transform", "opacity"], transitionDuration: reduced ? 0 : [380, 140], transitionTimingFunction: CSS_EASE_OUT,
                }} />
              </View>
            );
          })}
        </View>
        <View style={{ height: 20, marginTop: 6, flexDirection: "row", gap: few ? 8 : 0 }}>
          {few ? days.map((d, i) => (
            <Text key={d.key} numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ flex: 1, textAlign: "center", fontFamily: selected === i ? Typography.fontBold : Typography.fontMedium, fontSize: 12, lineHeight: 18, color: selected === i ? colors.text.primary : colors.text.tertiary }}>{d.tick}</Text>
          )) : days.map((d, i) => ((n - 1 - i) % 7 === 0 ? (
            // Раз в неделю, от сегодняшнего назад: подпись под каждым из тридцати не прочесть.
            <Text key={d.key} maxFontSizeMultiplier={1.15} style={{ position: "absolute", width: 48, left: `${((i + 0.5) / n) * 100}%`, marginLeft: i === n - 1 ? -44 : i < 2 ? -8 : -24, textAlign: i === n - 1 ? "right" : i < 2 ? "left" : "center", fontFamily: Typography.fontMedium, fontSize: 11.5, lineHeight: 18, color: colors.text.tertiary }}>{d.tick}</Text>
          ) : null))}
        </View>
      </View>
    </GestureDetector>
  );
}
