/** Что сказать о геолокации: одно состояние словами и дорога туда, где его исправляют. */
import type { Shared } from "../hooks/useGps";
import type { TrackGap, TrackStatus } from "../store/tracking";
import { clock, dayKey, dayMonth } from "./dates";
import { errorText } from "./error-text";
import { openAppSettings, openLocationSwitch } from "./outside";

export type Translate = (ru: string, uz: string) => string;
export interface Said { tone: "success" | "warning" | "danger" | "default"; title: string; text?: string; fix?: { label: string; run: () => void } }

const toSettings = (t: Translate) => ({ label: t("Открыть настройки", "Sozlamalarni ochish"), run: openAppSettings });
const toSwitch = (t: Translate) => ({ label: t("Включить геолокацию", "Geolokatsiyani yoqish"), run: () => { void openLocationSwitch(); } });

/** Что вышло из «Поделиться». Виноватым называется тот, кто виноват: раньше на сломанную сеть отвечали «проверьте GPS». */
export function sharedWords(shared: Shared, t: Translate): Said {
  switch (shared.state) {
    case "idle": return { tone: "default", title: t("Нажмите кнопку, чтобы отправить, где вы сейчас", "Hozir qayerdaligingizni yuborish uchun tugmani bosing") };
    case "looking": return { tone: "default", title: t("Определяем местоположение…", "Joylashuv aniqlanmoqda…") };
    case "sent": return { tone: "success", title: t("Геолокация отправлена", "Joylashuv yuborildi") };
    case "kept": return {
      tone: "warning", title: t("Точка сохранена в телефоне и уйдёт сама", "Nuqta telefonda saqlandi va o'zi ketadi"),
      text: shared.problem ? errorText(shared.problem) : t("Сначала уходят накопленные, эта — следом за ними.", "Avval to'planganlari ketadi, bu — ulardan keyin."),
    };
    case "refused": return { tone: "danger", title: t("Сервер не принял точку", "Server nuqtani qabul qilmadi"), text: errorText(shared.problem) };
    case "none": break;
  }
  if (shared.why === "permission") return { tone: "danger", title: t("Доступ к геолокации запрещён", "Joylashuvga ruxsat yo'q"), text: t("Разрешите его в настройках телефона.", "Telefon sozlamalarida ruxsat bering."), fix: toSettings(t) };
  if (shared.why === "service") return { tone: "danger", title: t("Геолокация выключена в самом телефоне", "Geolokatsiya telefonning o'zida o'chirilgan"), fix: toSwitch(t) };
  return { tone: "danger", title: t("Не удалось определить местоположение", "Joylashuv aniqlanmadi"), text: t("Под крышей телефон часто не видит спутники — выйдите наружу и попробуйте ещё раз.", "Tom ostida telefon ko'pincha sun'iy yo'ldoshlarni ko'rmaydi — tashqariga chiqib, qayta urinib ko'ring.") };
}

/** Как слежение идёт на самом деле, а не как стоит переключатель. */
export function trackWords(status: TrackStatus | null, t: Translate): Said {
  if (!status) return { tone: "default", title: t("Включаем…", "Yoqilmoqda…") };
  const openOnly = t("Слежение только при открытой программе", "Kuzatuv faqat dastur ochiqligida");
  switch (status.trouble) {
    case "permission": return { tone: "danger", title: t("Слежение стоит", "Kuzatuv to'xtagan"), text: t("Телефон не разрешает программе знать, где вы.", "Telefon dasturga qayerdaligingizni bilishga ruxsat bermayapti."), fix: toSettings(t) };
    case "service": return { tone: "danger", title: t("Слежение стоит", "Kuzatuv to'xtagan"), text: t("Геолокация выключена в самом телефоне.", "Geolokatsiya telefonning o'zida o'chirilgan."), fix: toSwitch(t) };
    case "expo_go": return { tone: "warning", title: openOnly, text: t("В Expo Go на iPhone точки уходят раз в пять минут, пока программа открыта. В установленном приложении слежение работает и в фоне.", "iPhone'dagi Expo Go'da nuqtalar dastur ochiq paytda besh daqiqada bir ketadi. O'rnatilgan ilovada kuzatuv fonda ham ishlaydi.") };
    case "google": return { tone: "warning", title: openOnly, text: t("В этом телефоне нет служб Google, а без них в фоне место не узнать. Точка уходит раз в пять минут, пока программа открыта.", "Bu telefonda Google xizmatlari yo'q, ularsiz fonda joylashuvni bilib bo'lmaydi. Nuqta dastur ochiq paytda besh daqiqada bir ketadi.") };
    case "rough": return { tone: "warning", title: t("Место видно только примерно", "Joylashuv faqat taxminan ko'rinadi"), text: t("Телефону разрешено примерное место: на карте вы можете оказаться в километре от себя, и визиты не подтверждаются. Включите в настройках точное.", "Telefonga faqat taxminiy joylashuv ruxsat etilgan: xaritada o'zingizdan bir kilometr narida ko'rinishingiz mumkin, tashriflar ham tasdiqlanmaydi. Sozlamalarda aniq joylashuvni yoqing."), fix: toSettings(t) };
    case "failed": return { tone: "warning", title: openOnly, text: t("Телефон не дал следить в фоне — точка уходит раз в пять минут, пока программа открыта.", "Telefon fonda kuzatishga ruxsat bermadi — nuqta dastur ochiq paytda besh daqiqada bir ketadi.") };
  }
  if (!status.always) return { tone: "warning", title: t("Слежение идёт, пока программу не закрыли", "Kuzatuv dastur yopilguncha ishlaydi"), text: t("Чтобы след не прерывался, выберите в настройках «Разрешить всегда».", "Yo'l uzilmasligi uchun sozlamalarda «Har doim ruxsat»ni tanlang."), fix: toSettings(t) };
  return { tone: "success", title: t("Слежение работает", "Kuzatuv ishlayapti") };
}

/** «10:42», а не сегодня — «23 дек, 18:05». */
export function pointTime(at: number, lang: "ru" | "uz", today: string): string {
  const d = new Date(at);
  return dayKey(d) === today ? clock(d.toISOString()) : `${dayMonth(d, lang)}, ${clock(d.toISOString())}`;
}

/** Когда молчало: «с 14:10 до 15:40». */
export function gapHours(gap: TrackGap, lang: "ru" | "uz", t: Translate, today: string): string {
  const [from, to] = [pointTime(gap.from, lang, today), pointTime(gap.to, lang, today)];
  return t(`с ${from} до ${to}`, `${from} dan ${to} gacha`);
}
