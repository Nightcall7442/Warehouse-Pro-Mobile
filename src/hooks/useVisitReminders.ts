/** Утром — сколько визитов на сегодня. Ставит сам телефон: сервер и связь для этого не нужны. */
import { useEffect } from "react";
import * as Notifications from "expo-notifications";
import { useQuery } from "@tanstack/react-query";
import { getPlans, type Plan } from "../api";
import { useT } from "../i18n";
import { walksVisits } from "../lib/tabs";
import { shiftDay } from "../lib/team-plans";
import { useAuthStore } from "../store/auth";
import { CHANNEL } from "./usePushNotifications";
import { useHour, useToday } from "./useToday";
import { AHEAD, useTodayPlans } from "./useTodayPlans";

/**
 * Одно в день, а не «за полчаса до визита»: у плана есть только дата, времени в
 * нём нет. По напоминанию на визит здесь уже было — каждые пять минут за рулём,
 * и люди отключали уведомления приложения целиком.
 *
 * Час — начало рабочего дня, до выезда.
 */
const REMINDER_HOUR = 9;

/** Один и тот же номер: новое напоминание встаёт на место прежнего, а не рядом. */
const REMINDER_ID = "visit-summary-reminder";

const waiting = (plans: readonly Plan[] | undefined) => plans?.filter(p => p.status === "planned").length;

/** Сколько визитов ждёт в этот день; undefined — неизвестно. */
function useWaitingOn(day: string, enabled: boolean): number | undefined {
  const { data } = useQuery({
    queryKey: [AHEAD, day],
    queryFn: async () => { const r = await getPlans(undefined, day); return Array.isArray(r) ? r : []; },
    enabled, retry: false, staleTime: 60 * 60_000,
  });
  return enabled ? waiting(data) : undefined;
}

/**
 * Напоминание ставится на ближайшее утро с визитами.
 *
 * Ставилось только на сегодняшнее — и только если приложение открыли до девяти.
 * Кто открывал его уже в дороге, напоминания не видел никогда: на завтра его
 * никто не ставил. Заглядываем на три дня: в субботу понедельник — второй, а
 * перед праздником — третий.
 */
export function useVisitReminders() {
  const t = useT();
  // Начальнику тот же запрос отдаёт визиты всей команды: утром он читал «Запланировано визитов: 57».
  const mine = useAuthStore(s => s.isAuthenticated && walksVisits(s.user?.role));
  const nobody = useAuthStore(s => !s.isLoading) && !mine;

  const { plans } = useTodayPlans({ enabled: mine });
  const today = waiting(plans);
  // Часы идут: программа со слежением живёт сутками, и дни, взятые при запуске, кончались вместе с напоминаниями.
  const date = useToday();
  const morning = useHour() < REMINDER_HOUR;
  const onToday = morning && today !== undefined && today > 0;
  const further = mine && today !== undefined && !onToday;

  const days = [0, 1, 2, 3].map(ahead => shiftDay(date, ahead));
  const first = useWaitingOn(days[1], further);
  const second = useWaitingOn(days[2], further && first === 0);
  const third = useWaitingOn(days[3], further && first === 0 && second === 0);

  const next = onToday ? 0 : [first, second, third].findIndex(n => n !== undefined && n > 0) + 1;
  const day = onToday || next > 0 ? days[next] : null;
  const count = (onToday ? today : [first, second, third][next - 1]) ?? 0;
  // Не доехало — прежнее напоминание не трогаем: визиты могли и остаться.
  const nothing = nobody || (further && third === 0);

  useEffect(() => {
    if (nothing) {
      Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => {});
      return;
    }
    if (!day) return;
    const at = new Date(`${day}T00:00:00`);
    at.setHours(REMINDER_HOUR);
    Notifications.scheduleNotificationAsync({
      identifier: REMINDER_ID,
      content: {
        title: t("План на сегодня", "Bugungi reja"),
        body: count === 1
          ? t("Запланирован 1 визит", "1 ta tashrif rejalangan")
          : t(`Запланировано визитов: ${count}`, `${count} ta tashrif rejalangan`),
        data: { type: "visit_reminder" },
        sound: true,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    }).catch(() => {});
  }, [nothing, day, count, t]);
}
