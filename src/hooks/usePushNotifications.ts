/** Толчки на телефон: завести канал и адрес, открыть нажатое, перечитать то, о чём пришло. */
import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { registerPushToken } from "../api";
import { plansPlace } from "../lib/notices";
import { openPlace } from "../lib/open-place";
import { PUSH_ADDRESS_KEY } from "../lib/push-address";
import { SecureStore } from "../storage";
import { useAuthStore } from "../store/auth";
import { useBrandingStore } from "../store/branding";
import { AHEAD } from "./useTodayPlans";

/** Канал Android, в который пишет и сервер (push-service.ts), и утреннее напоминание. */
export const CHANNEL = "default";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/**
 * Канал — раньше вопроса о разрешении.
 *
 * Android 13+ не покажет сам вопрос «Разрешить уведомления?», пока у приложения
 * нет ни одного канала. Канал заводился последним, после удачной регистрации
 * адреса, а она без ключей Google не удаётся никогда: вопроса не было, и молчало
 * даже утреннее напоминание, которому сервер не нужен.
 */
async function openChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    // Имя видно в настройках уведомлений телефона — ещё одно место, где
    // организации со своей маркой показывали имя поставщика.
    name: useBrandingStore.getState().branding.companyName,
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#3b6fe0",
  }).catch(() => {});
}

/** Разрешено ли. Спрашивает только при первом заходе: переспрашивать на каждое возвращение незачем. */
async function allowed(ask: boolean): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  if (status === "granted" || !ask) return status === "granted";
  return (await Notifications.requestPermissionsAsync()).status === "granted";
}

/**
 * Куда ведёт нажатое уведомление.
 *
 * Незнакомый вид — в список уведомлений: сервер может научиться новому раньше,
 * чем обновится телефон.
 */
export function openNotification(data: Record<string, unknown> | null | undefined): void {
  const orderId = Number(data?.orderId);
  const role = useAuthStore.getState().user?.role;
  switch (data?.type) {
    case "delivery":
    case "order.assigned":
      return openPlace("/(tabs)/deliveries");
    case "salary.paid":
      return openPlace("/salary");
    // Вам назначили, перенесли или сняли визит; утреннее «План на сегодня».
    case "plan":
    case "visit_reminder":
      return openPlace(plansPlace(role) ?? "/notifications");
    case "order":
    case "order.created":
    case "order.delivered":
    case "order.failed":
    case "order.status_changed":
      return openPlace(orderId > 0 ? `/order/${orderId}` : "/(tabs)/orders");
    default:
      return openPlace("/notifications");
  }
}

/** Что устарело, раз пришло такое: открытый экран перечитает это сам. */
function touchedBy(type: unknown): readonly QueryKey[] {
  const always: QueryKey[] = [["notifications"], ["notificationCounts"]];
  if (type === "delivery") return [...always, ["myDeliveries"]];
  if (type === "plan") return [...always, ["plans"], [AHEAD], ["supervisorPlans"]];
  if (type === "salary.paid") return [...always, ["mySalary"], ["myPayouts"]];
  if (typeof type === "string" && type.startsWith("order")) return [...always, ["myOrders"], ["companyOrders"], ["orderCounts"], ["order"]];
  return always;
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
  const qc = useQueryClient();
  /** Адрес, который сервер уже знает, и спрашивали ли разрешение в этот запуск. */
  const known = useRef<string | null>(null);
  const asked = useRef(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    let busy = false;

    /** Телефон был без связи или уведомления ему разрешили только что — вернулись в приложение, и он пробует снова. */
    async function register() {
      if (busy || known.current) return;
      busy = true;
      try {
        await openChannel();
        const ask = !asked.current;
        asked.current = true;
        if (!(await allowed(ask)) || cancelled) return;
        const { data: address } = await Notifications.getExpoPushTokenAsync();
        if (cancelled) return;
        await registerPushToken(address);
        known.current = address;
        await SecureStore.setItemAsync(PUSH_ADDRESS_KEY, address);
      } catch (e) {
        if (__DEV__) console.warn("[Push] Failed to register:", e);
      } finally {
        busy = false;
      }
    }

    void register();
    const back = AppState.addEventListener("change", state => { if (state === "active") void register(); });

    // Нажали на уведомление — открыто приложение или свёрнуто.
    const tapped = Notifications.addNotificationResponseReceivedListener(openOnce);
    // Пришло, пока приложение открыто: число на колоколе и сам список уже другие.
    const arrived = Notifications.addNotificationReceivedListener(n => {
      for (const queryKey of touchedBy(n.request.content.data?.type)) void qc.invalidateQueries({ queryKey });
    });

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
      // Следующий вошедший на этом телефоне регистрирует его на себя; прежнего
      // снимает выход (logout в api.ts), пока его ключ ещё действует.
      known.current = null;
      back.remove();
      tapped.remove();
      arrived.remove();
    };
  }, [isAuthenticated, qc]);
}
