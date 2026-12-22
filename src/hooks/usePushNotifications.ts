// Warehouse Pro — Push notifications registration and handling
import { useEffect, useRef } from "react";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { router } from "expo-router";
import { registerPushToken, removePushToken } from "../api";
import { useAuthStore } from "../store/auth";
import { useBrandingStore } from "../store/branding";
import { SecureStore } from "../storage";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function getExpoPushToken(): Promise<string | null> {
  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== "granted") {
    if (__DEV__) console.warn("[Push] Push notification permission not granted");
    return null;
  }

  const tokenData = await Notifications.getExpoPushTokenAsync();
  return tokenData.data;
}

/**
 * Куда ведёт нажатое уведомление.
 *
 * Знали четыре вида, а сервер шлёт и другие: «delivery» (назначен курьеру),
 * «order» (новый заказ офису), «order.status_changed» и «salary.paid». Их
 * нажатие просто открывало приложение. Незнакомый вид — в список уведомлений:
 * сервер может научиться новому раньше, чем обновится телефон.
 */
export function openNotification(data: Record<string, unknown> | null | undefined) {
  const orderId = Number(data?.orderId);
  switch (data?.type) {
    case "delivery":
    case "order.assigned":
      return router.push("/(tabs)/deliveries");
    case "salary.paid":
      return router.push("/salary");
    case "order":
    case "order.created":
    case "order.delivered":
    case "order.failed":
    case "order.status_changed":
      return orderId > 0 ? router.push(`/order/${orderId}`) : router.push("/(tabs)/orders");
    default:
      return router.push("/notifications");
  }
}

const OPENED_KEY = "push_last_opened";
let lastOpened: string | null = null;

/** Одно нажатие — один переход, и память об этом переживает перезапуск. */
function openOnce(response: Notifications.NotificationResponse) {
  const { identifier, content } = response.notification.request;
  if (identifier === lastOpened) return;
  lastOpened = identifier;
  SecureStore.setItemAsync(OPENED_KEY, identifier).catch(() => {});
  openNotification(content.data);
}

export function usePushNotifications() {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  const tokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;

    let cancelled = false;

    async function register() {
      try {
        const token = await getExpoPushToken();
        if (cancelled || !token) return;

        tokenRef.current = token;
        await registerPushToken(token);

        // Android needs a notification channel
        if (Platform.OS === "android") {
          await Notifications.setNotificationChannelAsync("default", {
            // Имя канала сотрудник видит в настройках уведомлений Android —
            // ещё одно место, где организации со своей маркой показывали имя
            // поставщика. Канал заводится заново при каждом запуске, поэтому
            // имя подтягивается из бренда, сохранённого на устройстве.
            name: useBrandingStore.getState().branding.companyName,
            importance: Notifications.AndroidImportance.HIGH,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: "#3b6fe0",
          });
        }
      } catch (e) {
        if (__DEV__) console.warn("[Push] Failed to register:", e);
      }
    }

    register();

    // Listen for notification taps (foreground + background)
    const responseSubscription = Notifications.addNotificationResponseReceivedListener(openOnce);

    /*
      Уведомление уводит с главной только если приложение открыли ИМ.

      getLastNotificationResponseAsync отдаёт последнее нажатое уведомление
      вообще — оно живёт в системе и после перезапуска. Из-за этого каждый
      обычный запуск приложения перебрасывал человека на экран заказа,
      которое он открывал позавчера: агент жмёт значок на рабочем столе и
      оказывается неизвестно где.

      Поэтому помним, какое уведомление уже открывали. Раньше свежесть
      считали по notification.date, но это время ПРИХОДА, а не нажатия:
      уведомление, пролежавшее дольше полминуты, не открывало ничего. На iOS
      это ещё и секунды, а не миллисекунды, — там не открывалось никакое.
      По времени судим лишь один раз, пока памяти нет: после обновления
      приложения старое нажатие не должно никуда увести.
    */
    const OPENED_BY_TAP_WITHIN_MS = 30_000;
    /*
      В вебе этого вызова нет вовсе: expo-notifications бросает «not available
      on web» на каждой загрузке (сборка для браузера — стенд и снимки). Нажатых
      уведомлений там не бывает, спрашивать незачем. catch — на случай, если
      нативная часть откажет и на телефоне: открыть приложение это не мешает.
    */
    if (Platform.OS !== "web") {
      Notifications.getLastNotificationResponseAsync().then(async (response) => {
        if (!response) return;
        const id = response.notification.request.identifier;
        const stored = await SecureStore.getItemAsync(OPENED_KEY);
        if (cancelled || stored === id) return;
        if (stored === null) {
          const date = Number(response.notification.date) || 0;
          const arrivedAt = date < 1e12 ? date * 1000 : date;
          if (Date.now() - arrivedAt >= OPENED_BY_TAP_WITHIN_MS) {
            await SecureStore.setItemAsync(OPENED_KEY, id);
            return;
          }
        }
        openOnce(response);
      }).catch(() => {});
    }

    return () => {
      cancelled = true;
      responseSubscription.remove();
    };
  }, [isAuthenticated]);

  // Cleanup on logout.
  //
  // This runs after the store has already flipped to signed-out, which means
  // apiLogout() has usually invalidated the session and this call is rejected.
  // It's a best-effort belt: the authoritative cleanup is server-side, where
  // registerPushToken takes the token away from whoever held it last, so a
  // handed-over phone can't keep notifying the previous agent even when this
  // request never lands.
  useEffect(() => {
    if (isAuthenticated || !tokenRef.current) return;

    async function unregister() {
      try {
        await removePushToken();
      } catch (e) {
        if (__DEV__) console.warn("[Push] Failed to unregister:", e);
      } finally {
        tokenRef.current = null;
      }
    }

    unregister();
  }, [isAuthenticated]);
}
