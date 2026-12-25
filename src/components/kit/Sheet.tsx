/**
 * Шторка снизу — одна на всё приложение.
 *
 * Едет за пальцем, закрывается броском вниз, нажатием мимо и системным
 * «назад»; тянется и за шапку, и за содержимое, когда оно прокручено до верха.
 * Прежние шторки были окном с нарисованной сверху палочкой: палочка обещала,
 * что за неё можно тянуть, и ничего не делала.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Keyboard, Modal, Platform, Pressable, Text, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Feather from "@expo/vector-icons/Feather";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography, safeBottomPadding } from "../../theme";
import { EASE_OUT, SPRING_SETTLE, SPRING_SHEET, project } from "../../lib/motion";
import { useBox } from "../../hooks/useBox";
import { CONTENT_MAX } from "../../hooks/useContentWidth";
import { useKeyboardLift } from "../../hooks/useKeyboardLift";
import { useT } from "../../i18n";
import { PressableScale } from "../Animated";
import { SheetPortal } from "./SheetHost";
import { useSheetHost } from "./sheet-store";
import { OnBackdrop } from "./tone";

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  /** Стоит под прокруткой и не уезжает: главная кнопка шторки. */
  footer?: React.ReactNode;
  /** false — содержимое прокручивает себя само (свой FlatList). */
  scroll?: boolean;
  /** Есть несохранённое: шторка не уходит от броска, а зовёт onClose — пусть спросит. */
  locked?: boolean;
  /** false — мимо шторки закрыть нельзя, и «Закрыть» о подложке не говорится: нужен ответ. */
  closable?: boolean;
  /** Уехала совсем. */
  onGone?: () => void;
  /** В ней сразу набирают: клавиатура от поиска под ней переходит к её полю, а не прячется, чтобы тут же встать снова. */
  typing?: boolean;
  /** Занять почти весь экран сразу: списки с поиском. */
  tall?: boolean;
  testID?: string;
}

export function Sheet(props: SheetProps) {
  const { visible, onClose, onGone, typing } = props;
  const hosted = useSheetHost(s => s.mounted) && Platform.OS !== "ios";
  // Пока шторка уезжает, она ещё на экране — поэтому «показана» живёт дольше «открыта».
  const [shown, setShown] = useState(visible);
  if (visible && !shown) setShown(true);
  const left = useRef(onGone);
  useEffect(() => { left.current = onGone; });
  const gone = useCallback(() => { setShown(false); left.current?.(); }, []);
  /*
    Клавиатура уходит при каждой смене. Под открытой шторкой она осталась бы от
    поиска на странице и закрыла бы кнопки, а за закрытой — от поля в ней, и
    висела бы без поля вовсе (lib/keyboard).
  */
  const was = useRef(false);
  useEffect(() => {
    if (was.current === visible) return;
    was.current = visible;
    if (!visible || !typing) Keyboard.dismiss();
  }, [visible, typing]);
  if (!shown) return null;

  const body = <OnBackdrop value><SheetBody {...props} hosted={hosted} onGone={gone} /></OnBackdrop>;
  if (hosted) return <SheetPortal>{body}</SheetPortal>;
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>{body}</GestureHandlerRootView>
    </Modal>
  );
}

function SheetBody({
  visible, onClose, onGone, hosted, title, subtitle, children, footer, scroll = true, locked = false, closable = true, tall = false, testID,
}: SheetProps & { hosted: boolean; onGone: () => void }) {
  const colors = useThemeColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { height: windowH } = useWindowDimensions();
  const keyboard = useKeyboardLift();

  const h = useSharedValue(windowH);   // высота самой шторки
  const y = useSharedValue(windowH);   // насколько она опущена от своего места
  const scrollY = useSharedValue(0);
  const from = useSharedValue(0);
  const anchor = useSharedValue(0);
  const placed = useRef(false);

  const sheet = useRef<View>(null);
  const onLayout = useBox(sheet, ({ height: next }) => {
    h.set(next);
    if (placed.current) return;
    placed.current = true;
    y.set(next);
    y.set(withSpring(0, SPRING_SHEET));
  }, true);

  // Закрыли снаружи (кнопкой, «Готово») — уезжает с того места, где стоит.
  useEffect(() => {
    if (visible) {
      if (placed.current) y.set(withSpring(0, SPRING_SHEET));
      return;
    }
    y.set(withTiming(h.get(), { duration: 200, easing: EASE_OUT }, () => { scheduleOnRN(onGone); }));
  }, [visible, h, y, onGone]);

  // Системное «назад»: в своём окне его ловит Modal, в корне — мы сами. Подписка
  // одна на всё время: новая встала бы впереди вопроса, который лежит сверху.
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!hosted || !visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { close.current(); return true; });
    return () => sub.remove();
  }, [hosted, visible]);

  const pans = useMemo(() => {
    const make = (content: boolean) => Gesture.Pan()
      .activeOffsetY(content ? 10 : [-10, 10])
      .failOffsetX([-24, 24])
      .onStart(() => { from.set(y.get()); anchor.set(0); })
      .onUpdate(e => {
        // Список прокручен — палец двигает его, а не шторку. Дошёл до верха —
        // шторка подхватывается с этого места, без прыжка.
        if (content && scrollY.get() > 0 && y.get() <= 0) { anchor.set(e.translationY); return; }
        const d = from.get() + e.translationY - anchor.get();
        // Вверх и у запертой — туго: видно, что дальше некуда.
        y.set(d < 0 ? d * 0.12 : locked ? d * 0.25 : d);
      })
      .onEnd(e => {
        if (content && y.get() <= 0) return;
        const away = y.get() + project(e.velocityY) > h.get() * 0.45;
        if (away && !locked) {
          y.set(withSpring(h.get(), { ...SPRING_SHEET, dampingRatio: 1, velocity: e.velocityY, overshootClamping: true }));
          scheduleOnRN(onClose);
          return;
        }
        y.set(withSpring(0, SPRING_SETTLE));
        if (away) scheduleOnRN(onClose);
      });
    return { head: make(false), body: Gesture.Simultaneous(make(true), Gesture.Native()) };
  }, [locked, onClose, anchor, from, h, scrollY, y]);

  const onScroll = useAnimatedScrollHandler(e => { scrollY.set(e.contentOffset.y); });
  const card = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() - keyboard.lift.get() }] }));
  const shade = useAnimatedStyle(() => ({ opacity: interpolate(y.get(), [0, h.get()], [1, 0], Extrapolation.CLAMP) }));

  const up = keyboard.height > 0;
  // Клавиатура закрывает и системную полосу: отступ под неё больше не нужен.
  const bottom = up ? Spacing.base + (Platform.OS === "android" ? insets.bottom : 0) : safeBottomPadding(insets.bottom, Spacing.base);
  const roof = windowH - insets.top - Spacing.xl - keyboard.height;
  const inner = { paddingHorizontal: Spacing.lg, paddingBottom: footer ? Spacing.md : bottom } as const;

  return (
    <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, justifyContent: "flex-end" }}>
      <Animated.View style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg.overlayDark }, shade]}>
        <Pressable onPress={onClose} accessible={closable} accessibilityLabel={t("Закрыть", "Yopish")} accessibilityRole="button" style={{ flex: 1 }} />
      </Animated.View>
      <Animated.View
        ref={sheet}
        testID={testID}
        onLayout={onLayout}
        style={[{
          maxHeight: roof, height: tall ? roof : undefined, width: "100%", maxWidth: CONTENT_MAX, alignSelf: "center",
          backgroundColor: colors.bg.secondary, borderCurve: "continuous",
          borderTopLeftRadius: Radii["2xl"], borderTopRightRadius: Radii["2xl"],
        }, card]}
      >
        {/* Продолжение вниз: когда шторку тянут вверх, под ней не должно открываться дно. */}
        <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: -160, height: 160, backgroundColor: colors.bg.secondary }} />
        <GestureDetector gesture={pans.head}>
          <View collapsable={false} style={{ paddingHorizontal: Spacing.lg, paddingBottom: title ? Spacing.md : Spacing.xs }}>
            <View style={{ alignSelf: "center", width: 36, height: 5, borderRadius: 3, marginTop: 8, marginBottom: 12, backgroundColor: colors.border.strong }} />
            {title ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text accessibilityRole="header" numberOfLines={2} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.xl, lineHeight: 26, color: colors.text.primary }}>{title}</Text>
                  {subtitle ? <Text numberOfLines={1} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, marginTop: 1 }}>{subtitle}</Text> : null}
                </View>
                <PressableScale onPress={onClose} haptic="none" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel={t("Закрыть", "Yopish")}
                  style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.elevated }}>
                  <Feather name="x" size={18} color={colors.text.secondary} />
                </PressableScale>
              </View>
            ) : null}
          </View>
        </GestureDetector>
        {scroll ? (
          <GestureDetector gesture={pans.body}>
            <Animated.ScrollView
              onScroll={onScroll} scrollEventThrottle={16} bounces={false} overScrollMode="never"
              keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
              style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={inner}
            >
              {children}
            </Animated.ScrollView>
          </GestureDetector>
        ) : <View style={{ flexShrink: 1, flexGrow: tall ? 1 : 0, paddingBottom: footer ? 0 : bottom }}>{children}</View>}
        {footer ? <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: bottom }}>{footer}</View> : null}
      </Animated.View>
    </View>
  );
}
