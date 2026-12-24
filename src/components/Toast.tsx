import { useCallback, useEffect, useMemo } from "react";
import { Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Feather from "@expo/vector-icons/Feather";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useToastStore, type ToastVariant } from "../store/toast";
import { useThemeColors, useThemeStore } from "../store/theme";
import { Radii, Spacing, Typography, soft } from "../theme";
import { EASE_OUT, SPRING_SHEET, project } from "../lib/motion";

/** Ошибку читают дольше, чем «Готово»: в ней надо понять, что делать. */
const LIVES_MS: Record<ToastVariant, number> = { success: 2600, info: 3200, warning: 4200, error: 4800 };

const ICONS: Record<ToastVariant, keyof typeof Feather.glyphMap> = {
  success: "check",
  error:   "alert-circle",
  info:    "info",
  warning: "alert-triangle",
};

/**
 * Сообщение сверху — вместо системного окна там, где выбора нет: «заказ
 * отправлен», «не удалось». Одно на приложение, стоит в корне над экранами.
 *
 * Вопросы («Отменить заказ?») остаются за Alert.alert: сообщение не умеет
 * ждать ответа и не должно.
 */
export function ToastHost() {
  const toast = useToastStore(s => s.toast);
  // key: новое сообщение — новая плашка со своим временем. Раньше уход старой
  // гасил и ту, что пришла вслед за ней («Заказ отправлен» не показывалось).
  return toast ? <ToastCard key={toast.id} id={toast.id} message={toast.message} variant={toast.variant} /> : null;
}

function ToastCard({ id, message, variant }: { id: number; message: string; variant: ToastVariant }) {
  const isDark = useThemeStore(s => s.isDark);
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const y = useSharedValue(-24);
  const seen = useSharedValue(0);

  // Убирает именно себя: если уже стоит следующее сообщение — не трогает его.
  const gone = useCallback(() => {
    if (useToastStore.getState().toast?.id === id) useToastStore.getState().hide();
  }, [id]);

  useEffect(() => {
    y.set(withSpring(0, SPRING_SHEET));
    seen.set(withTiming(1, { duration: 160, easing: EASE_OUT }));
    const timer = setTimeout(() => {
      y.set(withTiming(-24, { duration: 180, easing: EASE_OUT }));
      seen.set(withTiming(0, { duration: 180, easing: EASE_OUT }, () => { scheduleOnRN(gone); }));
    }, LIVES_MS[variant]);
    return () => clearTimeout(timer);
  }, [variant, gone, y, seen]);

  // Мешает — смахнули вверх. Вниз тянется туго: видно, что ушло бы наверх.
  const flick = useMemo(() => Gesture.Pan()
    .activeOffsetY([-6, 6])
    .onUpdate(e => { y.set(e.translationY < 0 ? e.translationY : e.translationY * 0.15); })
    .onEnd(e => {
      if (y.get() + project(e.velocityY) < -28) {
        seen.set(withTiming(0, { duration: 140, easing: EASE_OUT }));
        y.set(withSpring(-120, { ...SPRING_SHEET, dampingRatio: 1, velocity: e.velocityY, overshootClamping: true }, () => { scheduleOnRN(gone); }));
        return;
      }
      y.set(withSpring(0, SPRING_SHEET));
    }), [gone, seen, y]);

  const card = useAnimatedStyle(() => ({ opacity: seen.get(), transform: [{ translateY: y.get() }] }));
  const color = colors.status[variant === "error" ? "danger" : variant];
  const tint = variant === "error" ? colors.status.dangerDim : colors.status[`${variant}Dim`];

  return (
    <View pointerEvents="box-none" style={{ position: "absolute", top: insets.top + Spacing.sm, left: Spacing.lg, right: Spacing.lg, zIndex: 999, alignItems: "center" }}>
      <GestureDetector gesture={flick}>
        <Animated.View
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          style={[{
            flexDirection: "row", alignItems: "center", gap: Spacing.md, width: "100%", maxWidth: 480,
            backgroundColor: colors.bg.elevated, borderRadius: Radii.xl, borderCurve: "continuous", padding: 10, paddingRight: Spacing.lg,
            ...soft(isDark).raised, boxShadow: "0 8px 24px rgba(0,0,0,0.22)",
          }, card]}
        >
          <View style={{ width: 36, height: 36, borderRadius: 11, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: tint }}>
            <Feather name={ICONS[variant]} size={18} color={color} />
          </View>
          <Text style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.md, lineHeight: 20, color: colors.text.primary }} numberOfLines={3}>{message}</Text>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
