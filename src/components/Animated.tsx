// Warehouse Pro — живые детали: отклик на нажатие, появление, загрузка.
//
// Раньше здесь лежали одни обманки: «PressableScale» не сжималась, «Shimmer»
// не мерцал, «FadeIn» был простым View. Экраны от этого читались страницей:
// палец касается, а в ответ ничего. Теперь движение настоящее и считается в
// потоке интерфейса (react-native-reanimated), поэтому не рвётся, пока JS
// занят, и не держит процессор, когда ничего не меняется.
import React, { useState } from "react";
import { Platform, Pressable, View, type AccessibilityState, type Insets, type StyleProp, type ViewProps, type ViewStyle } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { useThemeStore } from "../store/theme";
import { APPEAR_MS, CSS_EASE_OUT, PRESS_MS, SMALL_MS } from "../lib/motion";
import { haptic as buzz, type HapticKind } from "../lib/haptics";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/*
  Пока палец только лёг, неизвестно, нажатие это или начало прокрутки. Без
  короткой задержки список под пальцем вспыхивал бы строкой на каждое
  движение. Быстрое касание задержка не съедает: отклик показывается в момент
  отпускания.
*/
const PRESS_DELAY = 45;

/*
  Запас вокруг кнопки: многие рисуются 32–36 точек, а палец надёжно попадает с
  44. Где кнопки стоят вплотную, передают свой hitSlop.
*/
const DEFAULT_HIT_SLOP: Insets = { top: 6, bottom: 6, left: 6, right: 6 };

interface PressProps {
  children: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  haptic?: HapticKind;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
  accessibilityRole?: "button" | "link" | "radio" | "checkbox" | "switch" | "tab";
  hitSlop?: Insets;
  testID?: string;
}

function usePress({ onPress, onLongPress, haptic, disabled }: Pick<PressProps, "onPress" | "onLongPress" | "haptic" | "disabled">) {
  const [pressed, setPressed] = useState(false);
  return {
    pressed: pressed && !disabled,
    handlers: {
      onPressIn: () => setPressed(true),
      onPressOut: () => setPressed(false),
      onPress: () => { if (haptic) buzz(haptic); onPress?.(); },
      onLongPress: onLongPress ? () => { buzz("heavy"); onLongPress(); } : undefined,
      unstable_pressDelay: PRESS_DELAY,
      disabled,
    },
  };
}

/** Кнопка, плитка, карточка: чуть сжимается под пальцем. */
export function PressableScale({
  children, onPress, onLongPress, style, scaleTo = 0.97, haptic = "light", disabled = false,
  accessibilityLabel, accessibilityHint, accessibilityState, accessibilityRole = "button", hitSlop = DEFAULT_HIT_SLOP, testID,
}: PressProps & { scaleTo?: number }) {
  const reduced = useReducedMotion();
  const { pressed, handlers } = usePress({ onPress, onLongPress, haptic, disabled });
  return (
    <AnimatedPressable
      {...handlers}
      testID={testID}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ ...accessibilityState, disabled }}
      style={[
        style,
        {
          opacity: disabled ? 0.5 : pressed && reduced ? 0.8 : 1,
          transform: [{ scale: pressed && !reduced ? scaleTo : 1 }],
          transitionProperty: ["transform", "opacity"],
          transitionDuration: PRESS_MS,
          transitionTimingFunction: CSS_EASE_OUT,
        },
      ]}
    >
      {children}
    </AnimatedPressable>
  );
}

/**
 * Строка списка во всю ширину: подсвечивается, а не сжимается — сжатая строка
 * читается как «поехал весь экран». Переход на другой экран и есть ответ на
 * нажатие, поэтому без отклика в руку.
 */
export function PressableRow({
  children, onPress, onLongPress, style, haptic = "none", disabled = false,
  accessibilityLabel, accessibilityHint, accessibilityState, accessibilityRole = "button", hitSlop, testID,
}: PressProps) {
  const isDark = useThemeStore(s => s.isDark);
  const { pressed, handlers } = usePress({ onPress, onLongPress, haptic, disabled });
  // Прозрачный край — тем же цветом: иначе переход идёт через серый.
  const lit = isDark ? "rgba(255,255,255,0.06)" : "rgba(14,79,73,0.07)";
  const calm = isDark ? "rgba(255,255,255,0)" : "rgba(14,79,73,0)";
  return (
    <AnimatedPressable
      {...handlers}
      testID={testID}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ ...accessibilityState, disabled }}
      aria-checked={accessibilityState?.checked}
      style={[
        style,
        {
          backgroundColor: pressed ? lit : calm,
          transitionProperty: "backgroundColor",
          // Загорается сразу, гаснет мягко: так же ведут себя системные списки.
          transitionDuration: pressed ? 40 : SMALL_MS,
          transitionTimingFunction: "linear",
        },
      ]}
    >
      {children}
    </AnimatedPressable>
  );
}

const APPEAR = { from: { opacity: 0, transform: [{ translateY: 8 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };

/**
 * Кусок экрана мягко проявляется, когда пришли данные.
 *
 * Очередь короткая: дольше 160 мс последний блок ждать незачем. В строках
 * длинных списков не ставить — они рождаются заново при каждой прокрутке.
 */
export function FadeInItem({ children, delay = 0, style, pointerEvents }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle>; pointerEvents?: ViewProps["pointerEvents"] }) {
  const reduced = useReducedMotion();
  if (reduced) return <View collapsable={false} pointerEvents={pointerEvents} style={style}>{children}</View>;
  return (
    <Animated.View
      pointerEvents={pointerEvents}
      style={[
        style,
        {
          animationName: APPEAR,
          animationDuration: APPEAR_MS,
          animationDelay: Math.min(delay, 160),
          animationTimingFunction: CSS_EASE_OUT,
          animationFillMode: "backwards",
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const BREATHE = { from: { opacity: 1 }, to: { opacity: 0.45 } };

/** Место под данные, которые ещё едут: дышит, а не стоит мёртвым пятном. */
export function ShimmerSkeleton({ width, height, style, radius }: { width?: number | string; height: number; style?: StyleProp<ViewStyle>; radius?: number }) {
  const isDark = useThemeStore(s => s.isDark);
  const reduced = useReducedMotion();
  const box: ViewStyle = {
    height,
    width: (width ?? "100%") as ViewStyle["width"],
    borderRadius: radius ?? 12,
    backgroundColor: isDark ? "rgba(255,255,255,0.07)" : "rgba(14,79,73,0.08)",
  };
  if (reduced || Platform.OS === "web") return <View style={[box, style]} />;
  return (
    <Animated.View
      style={[
        box,
        style,
        {
          animationName: BREATHE,
          animationDuration: 900,
          animationIterationCount: "infinite",
          animationDirection: "alternate",
          animationTimingFunction: "ease-in-out",
        },
      ]}
    />
  );
}
