/**
 * Наружу из приложения: звонок и карта.
 *
 * Без canOpenURL: на Android 11 и новее он отвечает «нельзя» про звонок и
 * карты, хотя открыть их можно, — и кнопка молчала. Открываем сразу, а отказ
 * говорим словами.
 */
import { Linking } from "react-native";
import { tt } from "../i18n";
import { notify } from "../store/toast";

function open(url: string, failed: string): void {
  Linking.openURL(url).catch(() => notify.error(failed));
}

/** Номер, каким его поймёт телефон: «+998 91 555 10 00» → «+998915551000». */
export const dialable = (phone: string): string => phone.replace(/[^\d+]/g, "");

export function callPhone(phone: string): void {
  open(`tel:${dialable(phone)}`, tt("Не получилось начать звонок", "Qo'ng'iroq qilib bo'lmadi"));
}

export function openMap(url: string): void {
  open(url, tt("Не получилось открыть карту", "Xaritani ochib bo'lmadi"));
}
