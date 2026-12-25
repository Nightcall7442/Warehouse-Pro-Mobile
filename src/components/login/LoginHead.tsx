/**
 * Верх страницы входа: чья программа, язык и вопрос, на который отвечают ниже.
 *
 * Плашка забирает всё место, что осталось от полей, а под клавиатурой
 * сжимается до двух строк: поля и «Войти» видно всегда. Раньше полэкрана
 * держал лозунг, и кнопка на невысоком телефоне уходила за край.
 */
import React, { useRef, useState } from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLang, useLangStore, useT, type Lang } from "../../i18n";
import { useBrandingStore } from "../../store/branding";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { useBox } from "../../hooks/useBox";
import { afterKeyboard } from "../../lib/keyboard";
import { PressableScale } from "../Animated";
import { SecureImage } from "../SecureImage";
import { BrandLines, BrandMark } from "./BrandMark";

const MARK = 44;
/** Буква во весь просвет, но не больше этого; ниже LEAST она мешает, а не украшает. */
const MOST = 190;
const LEAST = 90;

export function LoginHead({ title, note, tight, onBack, busy }: {
  title: string; note: string;
  /** Открыта клавиатура: места осталось на название и поля. */
  tight: boolean;
  /** Есть куда вернуться — вместо знака стоит стрелка. */
  onBack?: () => void; busy?: boolean;
}) {
  const t = useT();
  const { hero } = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const insets = useSafeAreaInsets();
  const [room, setRoom] = useState(0);
  const space = useRef<View>(null);
  const onLayout = useBox(space, box => setRoom(Math.round(box.height)));
  const letter = Math.min(MOST, room - Spacing["2xl"] * 2);
  return (
    // Поля в минус: в тёмной теме у плашки линия по краю, и видно должно быть только нижнюю.
    <View style={{ flexGrow: 1, marginTop: -1, marginHorizontal: -1, paddingTop: insets.top + Spacing.md, paddingBottom: tight ? Spacing.lg : Spacing["2xl"], paddingHorizontal: Spacing.xl, borderBottomLeftRadius: Radii["2xl"], borderBottomRightRadius: Radii["2xl"], borderCurve: "continuous", overflow: "hidden", backgroundColor: hero.bg, ...(isDark ? soft(true).raised : null) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md, minHeight: MARK }}>
        {onBack ? (
          <PressableScale testID="login-back" onPress={() => afterKeyboard(onBack)} disabled={busy} haptic="light" accessibilityLabel={t("Назад", "Orqaga")}
            style={{ width: MARK, height: MARK, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", backgroundColor: hero.ink + "1f" }}>
            <Feather name="arrow-left" size={21} color={hero.ink} />
          </PressableScale>
        ) : <Mark />}
        <OrgName />
        <LangSwitch />
      </View>
      <View ref={space} pointerEvents="none" onLayout={onLayout} style={{ flexGrow: 1, flexBasis: Spacing.lg, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        {letter >= LEAST ? <View style={{ position: "absolute" }}><BrandLines height={letter} color={hero.ink} /></View> : null}
      </View>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size["2xl"], lineHeight: 35, letterSpacing: -0.6, color: hero.ink }}>{title}</Text>
      {tight ? null : <Text maxFontSizeMultiplier={1.3} style={{ marginTop: Spacing.xs, fontFamily: Typography.fontRegular, fontSize: Typography.size.md, lineHeight: 21, color: hero.inkSoft }}>{note}</Text>}
    </View>
  );
}

/**
 * До входа неизвестно, чей это телефон: знак организации — тот, что остался с
 * прошлого раза, а на новом телефоне и после выхода стоит знак программы.
 */
function Mark() {
  const logo = useBrandingStore(s => s.branding.logoUrl);
  if (!logo) return <BrandMark size={MARK} />;
  return (
    // Белая в обеих темах: знак организации может быть тёмным.
    <View style={{ width: MARK, height: MARK, borderRadius: Radii.md, borderCurve: "continuous", alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: "#ffffff" }}>
      <SecureImage uri={logo} style={{ width: MARK - 6, height: MARK - 6 }} resizeMode="contain" />
    </View>
  );
}

function OrgName() {
  const { hero } = useThemeColors();
  const name = useBrandingStore(s => s.branding.companyName);
  return <Text numberOfLines={2} maxFontSizeMultiplier={1.2} style={{ flex: 1, fontFamily: Typography.fontBold, fontSize: 16, lineHeight: 20, color: hero.ink }}>{name}</Text>;
}

const LANGS: { key: Lang; short: string; name: string }[] = [
  { key: "ru", short: "RU", name: "Русский" }, // i18n-ignore
  { key: "uz", short: "UZ", name: "O'zbekcha" },
];

/** Язык выбирают до входа: в профиле его находил только тот, кто уже прочёл экран. */
function LangSwitch() {
  const t = useT();
  const { hero } = useThemeColors();
  const lang = useLang();
  const setLang = useLangStore(s => s.setLang);
  return (
    <View testID="login-lang" accessibilityRole="radiogroup" accessibilityLabel={t("Язык", "Til")} style={{ flexDirection: "row", padding: 3, borderRadius: Radii.full, backgroundColor: hero.ink + "1f" }}>
      {LANGS.map(({ key, short, name }) => {
        const on = key === lang;
        return (
          <PressableScale key={key} testID={`login-lang-${key}`} onPress={() => { if (!on) void setLang(key); }} haptic={on ? "none" : "selection"} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={name}
            hitSlop={{ top: 8, bottom: 8, left: 0, right: 0 }} style={{ minWidth: 42, minHeight: 32, alignItems: "center", justifyContent: "center", borderRadius: Radii.full, backgroundColor: on ? hero.ink : "transparent" }}>
            <Text maxFontSizeMultiplier={1.1} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.sm, color: on ? hero.bg : hero.ink }}>{short}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}
