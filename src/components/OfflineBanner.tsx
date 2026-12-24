import { useEffect, useMemo, useState } from "react";
import { View, Text } from "react-native";
import Animated from "react-native-reanimated";
import NetInfo from "@react-native-community/netinfo";
import { usePathname, useRouter } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { Typography } from "../theme";
import { useThemeColors } from "../store/theme";
import { plural } from "../lib/plural";
import { APPEAR_MS, CSS_EASE_OUT } from "../lib/motion";
import { unsentWords, useUnsent } from "../lib/unsent";
import { useT } from "../i18n";
import { PressableScale } from "./Animated";

const STRIP = 30;
const DROP = { from: { opacity: 0, transform: [{ translateY: -STRIP }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };

/**
 * Полоса «нет связи / ждёт отправки / не принято» и всё приложение под ней.
 *
 * Полоса сама стоит под часами, поэтому экранам под ней верхний отступ уже не
 * нужен: пока она на экране, они получают ноль. Раньше отступ под вырез брали
 * оба — и над каждым заголовком висела пустая ладонь.
 *
 * Высота не анимируется: телефон на каждом кадре раскладывал бы заново весь
 * открытый экран. Место освобождается сразу, а въезжает в него сама надпись.
 *
 * Нажатие открывает список: у курьера и мерчандайзера вкладки «Заказы» нет, и
 * отказ сервера по их отметке иначе не увидел бы никто. На самом списке полоса
 * остаётся (убери её — и экран прыгнет вверх посреди перехода), но никуда не зовёт.
 */
export function OfflineBanner({ children }: { children?: React.ReactNode }) {
  const colors = useThemeColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [isOnline, setIsOnline] = useState(true);
  const unsent = useUnsent();
  const { total, refused } = unsent;
  const leads = usePathname() !== "/unsent" && total + refused > 0;

  useEffect(() => NetInfo.addEventListener(state => { setIsOnline(state.isConnected ?? true); }), []);

  const shown = !isOnline || total + refused > 0;
  const under = useMemo(() => (shown ? { ...insets, top: 0 } : insets), [shown, insets]);

  const words = unsentWords(unsent);
  const wait = t(`${words} ${plural(total, "ожидает", "ожидают", "ожидают")} отправки`, `${words} yuborishni kutmoqda`);
  const [text, icon, color, back]: [string, keyof typeof Feather.glyphMap, string, string] =
    !isOnline ? [total > 0 ? t("Нет связи", "Aloqa yo'q") + " · " + words : t("Нет подключения к интернету", "Internet aloqasi yo'q"), "wifi-off", colors.status.danger, colors.status.dangerDim]
    // Отказ важнее ожидания: ждущее уйдёт само, а этому нужен человек.
    : refused > 0 ? [leads ? t(`Сервер не принял: ${refused} · посмотреть`, `Server qabul qilmadi: ${refused} ta · ko'rish`) : t(`Сервер не принял: ${refused}`, `Server qabul qilmadi: ${refused} ta`), "alert-circle", colors.status.danger, colors.status.dangerDim]
    : [wait, "upload-cloud", colors.status.warning, colors.status.warningDim];

  // Знак цветом, слова обычными чернилами: работать без связи — штатно, сплошная
  // красная полоса поверх часов читалась как авария.
  const strip = (
    <Animated.View style={{ height: STRIP, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 16, animationName: DROP, animationDuration: APPEAR_MS, animationTimingFunction: CSS_EASE_OUT }}>
      <Feather name={icon} size={14} color={color} />
      <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ flexShrink: 1, fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, color: colors.text.primary }}>
        {text}
      </Text>
      {leads ? <Feather name="chevron-right" size={14} color={colors.text.secondary} style={{ marginLeft: -3 }} /> : null}
    </Animated.View>
  );

  return (
    <View style={{ flex: children ? 1 : undefined }}>
      {shown ? (
        <View accessibilityLiveRegion="polite" style={{ height: insets.top + STRIP, paddingTop: insets.top, overflow: "hidden", backgroundColor: back }}>
          {leads
            ? <PressableScale testID="unsent-strip" haptic="light" accessibilityLabel={text} onPress={() => router.navigate("/unsent")} hitSlop={{ top: insets.top, bottom: 12, left: 0, right: 0 }}>{strip}</PressableScale>
            : strip}
        </View>
      ) : null}
      {children ? <SafeAreaInsetsContext.Provider value={under}>{children}</SafeAreaInsetsContext.Provider> : null}
    </View>
  );
}
