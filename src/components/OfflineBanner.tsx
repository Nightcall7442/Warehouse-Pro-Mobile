import { useEffect, useMemo, useState } from "react";
import { View, Text } from "react-native";
import Animated from "react-native-reanimated";
import NetInfo from "@react-native-community/netinfo";
import { Feather } from "@expo/vector-icons";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { useOfflineStore, isOwnedBy } from "../store/offline";
import { useAuthStore } from "../store/auth";
import { useVisitQueue } from "../store/visit-queue";
import { useMyPendingShops } from "../store/shop-queue";
import { Typography } from "../theme";
import { useThemeColors } from "../store/theme";
import { plural } from "../lib/plural";
import { APPEAR_MS, CSS_EASE_OUT } from "../lib/motion";
import { useT } from "../i18n";

const STRIP = 30;
const DROP = { from: { opacity: 0, transform: [{ translateY: -STRIP }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };

/**
 * Полоса «нет связи / ждёт отправки» и всё приложение под ней.
 *
 * Полоса сама стоит под часами, поэтому экранам под ней верхний отступ уже не
 * нужен: пока она на экране, они получают ноль. Раньше отступ под вырез брали
 * оба — и над каждым заголовком висела пустая ладонь.
 *
 * Высота не анимируется: телефон на каждом кадре раскладывал бы заново весь
 * открытый экран. Место освобождается сразу, а въезжает в него сама надпись.
 */
export function OfflineBanner({ children }: { children?: React.ReactNode }) {
  const colors = useThemeColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const [isOnline, setIsOnline] = useState(true);
  const orders = useOfflineStore(s => s.orders);
  const deliveryActions = useOfflineStore(s => s.deliveryActions);
  // Только своё — как на вкладке «Заказы» (isOwnedBy): на сменном телефоне Б
  // читал «1 заказ ожидает» про заказ А, которого у него нигде нет.
  const userId = useAuthStore(s => s.user?.id);

  // Очереди считаются раздельно. Раньше они складывались в одно число, а
  // подпись всегда говорила «заказ/заказов» — и курьер, отметивший две доставки
  // без связи, читал наверху «2 заказов ожидают синхронизации». Заказов он не
  // создаёт вовсе: он искал их и не понимал, ушли его отметки или нет.
  const pendingOrders = orders.filter(o => !o.synced && isOwnedBy(o, userId)).length;
  const pendingActions = deliveryActions.filter(a => !a.synced && isOwnedBy(a, userId)).length;
  // Третья очередь — визиты; отвергнутые сервером не «ожидают», они показаны на плане.
  const pendingVisits = useVisitQueue(s => s.actions.filter(a => !a.synced && a.retryable !== false && isOwnedBy(a, userId)).length);
  // Четвёртая — новые магазины; отвергнутые показаны на вкладке «Магазины».
  const pendingShops = useMyPendingShops().filter(x => x.retryable !== false).length;
  const pendingCount = pendingOrders + pendingActions + pendingVisits + pendingShops;

  useEffect(() => {
    const unsub = NetInfo.addEventListener(state => {
      setIsOnline(state.isConnected ?? true);
    });
    return unsub;
  }, []);

  const shown = !isOnline || pendingCount > 0;
  const under = useMemo(() => (shown ? { ...insets, top: 0 } : insets), [shown, insets]);

  const color = !isOnline ? colors.status.danger : colors.status.warning;
  const icon: keyof typeof Feather.glyphMap = !isOnline ? "wifi-off" : "upload-cloud";

  // «Отправка», а не «синхронизация»: тем же словом названа эта очередь на
  // экране заказов, и человеку незачем догадываться, что это одно и то же.
  // Глагол согласуется с общим числом: при одной записи выходило «1 заказ
  // ожидают синхронизации».
  // По-узбекски число не склоняет слово: «3 ta buyurtma» — одна форма на всё.
  const parts = [
    pendingOrders > 0 ? t(`${pendingOrders} ${plural(pendingOrders, "заказ", "заказа", "заказов")}`, `${pendingOrders} ta buyurtma`) : null,
    pendingActions > 0 ? t(`${pendingActions} ${plural(pendingActions, "отметка", "отметки", "отметок")} доставки`, `${pendingActions} ta yetkazish belgisi`) : null,
    pendingVisits > 0 ? t(`${pendingVisits} ${plural(pendingVisits, "визит", "визита", "визитов")}`, `${pendingVisits} ta tashrif`) : null,
    pendingShops > 0 ? t(`${pendingShops} ${plural(pendingShops, "магазин", "магазина", "магазинов")}`, `${pendingShops} ta do'kon`) : null,
  ].filter((x): x is string => Boolean(x));
  const and = t(" и ", " va ");
  const queued = parts.length > 1 ? parts.slice(0, -1).join(", ") + and + parts[parts.length - 1] : (parts[0] ?? "");

  const text = !isOnline
    ? t("Нет подключения к интернету", "Internet aloqasi yo'q")
    : t(`${queued} ${plural(pendingCount, "ожидает", "ожидают", "ожидают")} отправки`, `${queued} yuborishni kutmoqda`);

  return (
    <View style={{ flex: children ? 1 : undefined }}>
      {shown ? (
        <View accessibilityLiveRegion="polite" style={{ height: insets.top + STRIP, paddingTop: insets.top, overflow: "hidden", backgroundColor: !isOnline ? colors.status.dangerDim : colors.status.warningDim }}>
          {/* Знак цветом, слова обычными чернилами: работать без связи — штатно,
              сплошная красная полоса поверх часов читалась как авария. */}
          <Animated.View style={{ height: STRIP, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 16, animationName: DROP, animationDuration: APPEAR_MS, animationTimingFunction: CSS_EASE_OUT }}>
            <Feather name={icon} size={14} color={color} />
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ flexShrink: 1, fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, color: colors.text.primary }}>
              {text}
            </Text>
          </Animated.View>
        </View>
      ) : null}
      {children ? <SafeAreaInsetsContext.Provider value={under}>{children}</SafeAreaInsetsContext.Provider> : null}
    </View>
  );
}
