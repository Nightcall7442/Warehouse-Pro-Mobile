/*
  Предложить курьеру включить слежение — раз в день, при первом выезде.

  ── Почему не включать самим ───────────────────────────────────────────────

  Взять заказ в доставку и согласиться на запись маршрута — разные решения.
  Включи экран доставок слежение сам, человек не увидел бы раскрытия (кто
  видит след, как выключить), а переключатель на вкладке GPS показывал бы
  «выключено», пока задача пишет маршрут: признак включения хранит только
  сама вкладка (gps_auto_track). Поэтому выезд лишь приводит курьера на
  вкладку GPS, и там то же окно согласия, что у переключателя.

  ── Почему раз в день ──────────────────────────────────────────────────────

  Отказался — значит отказался: вести его на тот же экран на каждой из
  тридцати точек — уже давление, а не вопрос. Ключ — по человеку: на сменном
  телефоне сменщик получит свой вопрос.
*/

import AsyncStorage from "@react-native-async-storage/async-storage";
import { businessToday } from "./business-day";

/** Тот же ключ, что у переключателя на вкладке GPS. */
const AUTO_TRACK_KEY = "gps_auto_track";
const offerKey = (userId: number) => `gps_offer_day:${userId}`;

/**
 * Вести ли курьера на вкладку GPS. Да — и день запоминается сразу: второй
 * выезд того же дня уже не спрашивает. Хранилище не читается — не ведём:
 * лишний вопрос хуже пропущенного.
 */
export async function claimGpsOffer(userId: number, now: Date = new Date()): Promise<boolean> {
  try {
    const [on, offered] = await Promise.all([AsyncStorage.getItem(AUTO_TRACK_KEY), AsyncStorage.getItem(offerKey(userId))]);
    if (on === "true") return false;
    const today = businessToday(now);
    if (offered === today) return false;
    await AsyncStorage.setItem(offerKey(userId), today);
    return true;
  } catch {
    return false;
  }
}
