/**
 * Главное действие экрана, висит в углу над списком.
 *
 * Вверху списка — с подписью; листают вниз — сворачивается в значок, чтобы не
 * закрывать суммы в строках; потянули вверх — подпись возвращается. Раньше
 * здесь висел круг без подписи, а такая же кнопка стояла ещё и в шапке.
 */
import React, { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { useAnimatedReaction, useReducedMotion, useSharedValue, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { CSS_EASE_OUT, PRESS_MS, SMALL_MS } from "../../lib/motion";
import { haptic } from "../../lib/haptics";
import { useBox } from "../../hooks/useBox";
import { FAB_SIZE as SIZE } from "./sizes";

const PAD = 18;
const ICON = 22;

/** Свёрнута ли кнопка: решает направление прокрутки, а не каждый её кадр. */
function useFolded(y: SharedValue<number>) {
  const [folded, setFolded] = useState(false);
  const state = useSharedValue(false);
  useAnimatedReaction(() => y.get(), (now, before) => {
    if (before === null) return;
    const step = now - before;
    const next = now < 24 ? false : step > 3 ? true : step < -3 ? false : state.get();
    if (next === state.get()) return;
    state.set(next);
    scheduleOnRN(setFolded, next);
  });
  return folded;
}

export function ActionFab({ y, icon = "plus", label, onPress, testID }: {
  y: SharedValue<number>; icon?: keyof typeof Feather.glyphMap; label: string; onPress: () => void; testID?: string;
}) {
  const colors = useThemeColors();
  const reduced = useReducedMotion();
  const folded = useFolded(y);
  const [full, setFull] = useState(0);
  const body = useRef<View>(null);
  const onLayout = useBox(body, box => setFull(Math.ceil(box.width)));
  const [pressed, setPressed] = useState(false);
  const small = folded && full > 0;
  const move = { transitionDuration: reduced ? 0 : SMALL_MS, transitionTimingFunction: CSS_EASE_OUT } as const;
  const width = small ? SIZE : full;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={{
        position: "absolute", right: Spacing.lg, bottom: Spacing.lg, height: SIZE, opacity: full ? 1 : 0,
        transform: [{ scale: pressed && !reduced ? 0.97 : 1 }], transitionProperty: "transform", transitionDuration: PRESS_MS, transitionTimingFunction: CSS_EASE_OUT,
      }}
    >
      {/* Подложка без содержимого: её ширину можно вести, не перекладывая соседей.
          Пока подпись не измерена — во всю ширину: иначе подложка при открытии
          экрана вырастала из ничего, а подпись уже висела поверх списка. */}
      <Animated.View pointerEvents="none" style={{
        position: "absolute", top: 0, bottom: 0, right: 0, width: width || "100%", borderRadius: 18, borderCurve: "continuous", backgroundColor: colors.brand.cta,
        boxShadow: "0 6px 18px rgba(0,0,0,0.28)", transitionProperty: "width", ...move,
      }} />
      <View ref={body} pointerEvents="none" onLayout={onLayout} style={{ height: SIZE, flexDirection: "row", alignItems: "center", gap: 9, paddingLeft: PAD, paddingRight: PAD + 4 }}>
        <Animated.View style={{ transform: [{ translateX: small ? full - SIZE / 2 - PAD - ICON / 2 : 0 }], transitionProperty: "transform", ...move }}>
          <Feather name={icon} size={ICON} color={colors.brand.ctaInk} />
        </Animated.View>
        <Animated.Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.brand.ctaInk, opacity: small ? 0 : 1, transitionProperty: "opacity", ...move }}>{label}</Animated.Text>
      </View>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        onPress={() => { haptic("light"); onPress(); }}
        style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: width || "100%" }}
      />
    </Animated.View>
  );
}
