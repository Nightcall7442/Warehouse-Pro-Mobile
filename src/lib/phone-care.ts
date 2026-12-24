/**
 * Что включить в этом телефоне, чтобы он не закрывал программу в кармане.
 *
 * Общего включателя у Android нет, у каждой оболочки он свой. Названия пунктов —
 * из инструкций Samsung, Huawei и AdGuard; на другой версии слово может чуть
 * отличаться. Страница программы, где всё это лежит, открывается одной кнопкой.
 */
import { Platform } from "react-native";

type Translate = (ru: string, uz: string) => string;

function maker(): string {
  if (Platform.OS === "ios") return "apple";
  const { Brand = "", Manufacturer = "" } = (Platform.constants ?? {}) as { Brand?: string; Manufacturer?: string };
  return `${Brand} ${Manufacturer}`.toLowerCase();
}

export function careSteps(t: Translate, phone = maker()): string[] {
  const is = (...names: string[]) => names.some(name => phone.includes(name));
  const lock = t("Откройте недавние программы, подержите или потяните вниз Warehouse Pro и нажмите замок.", "So'nggi dasturlarni oching, Warehouse Pro'ni bosib turing yoki pastga torting va qulfni bosing.");
  if (is("apple")) return [
    t("Не смахивайте программу из недавних: после этого iPhone останавливает слежение.", "Dasturni so'nggilar ro'yxatidan surib yopmang: shundan keyin iPhone kuzatuvni to'xtatadi."),
    t("В настройках программы выберите «Геопозиция» → «Всегда».", "Dastur sozlamalarida «Geopozitsiya» → «Har doim»ni tanlang."),
  ];
  if (is("xiaomi", "redmi", "poco")) return [
    t("Включите «Автозапуск».", "«Avtozapusk»ni yoqing."),
    t("Откройте «Экономия заряда батареи» (бывает «Контроль активности») и выберите «Без ограничений».", "«Batareya quvvatini tejash»ni (ba'zan «Faollik nazorati») oching va «Cheklovsiz»ni tanlang."),
    lock,
  ];
  if (is("oppo", "realme", "oneplus")) return [
    t("Откройте «Использование батареи», включите «Разрешить фоновую активность» и «Разрешить автозапуск».", "«Batareyadan foydalanish»ni oching, «Fon faolligiga ruxsat» va «Avtozapuskka ruxsat»ni yoqing."),
    lock,
  ];
  if (is("vivo", "iqoo")) return [
    t("Откройте «Разрешения» и включите «Автозапуск».", "«Ruxsatlar»ni oching va «Avtozapusk»ni yoqing."),
    t("В разделе «Батарея» разрешите работу в фоне.", "«Batareya» bo'limida fonda ishlashga ruxsat bering."),
    lock,
  ];
  if (is("huawei", "honor")) return [
    t("В настройках телефона откройте «Батарея» → «Запуск приложений».", "Telefon sozlamalarida «Batareya» → «Ilovalarni ishga tushirish»ni oching."),
    t("Выключите у Warehouse Pro автоматическое управление и включите все три переключателя.", "Warehouse Pro uchun avtomatik boshqaruvni o'chiring va uchala kalitni yoqing."),
    lock,
  ];
  if (is("samsung")) return [
    t("Откройте «Батарея» и выберите «Не ограничено».", "«Batareya»ni oching va «Cheklanmagan»ni tanlang."),
    t("В настройках батареи телефона уберите Warehouse Pro из «Приложений в режиме сна».", "Telefonning batareya sozlamalarida Warehouse Pro'ni «Uyqudagi ilovalar»dan olib tashlang."),
  ];
  if (is("tecno", "infinix", "itel", "transsion")) return [
    t("Откройте «Батарея», разрешите работу в фоновом режиме и выберите «Без ограничений».", "«Batareya»ni oching, fon rejimida ishlashga ruxsat bering va «Cheklovsiz»ni tanlang."),
    t("В настройках телефона найдите «Управление автозапуском» и включите Warehouse Pro.", "Telefon sozlamalarida «Avtozapuskni boshqarish»ni toping va Warehouse Pro'ni yoqing."),
    lock,
  ];
  return [t("Откройте «Батарея» и выберите «Без ограничений».", "«Batareya»ni oching va «Cheklovsiz»ni tanlang."), lock];
}
