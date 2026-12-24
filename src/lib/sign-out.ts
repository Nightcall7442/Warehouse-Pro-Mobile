import { Alert } from "react-native";
import { tt } from "../i18n";
import { unsentNow, unsentWords } from "./unsent";

/**
 * Выход — с вопросом и честно о том, что ещё не ушло.
 *
 * Уйдёт оно только под этим же человеком и только с этого телефона, а спрашивали
 * «Вы уверены?». Агент выходил, сдавал телефон — и его заказы лежали в нём, пока
 * кто-нибудь не хватится.
 */
export function confirmSignOut(signOut: () => void): void {
  const unsent = unsentNow();
  const { total, refused } = unsent;
  const words = unsentWords(unsent);
  const stay = { text: tt("Остаться", "Qolish"), style: "cancel" as const };

  if (total + refused === 0) {
    Alert.alert(tt("Выйти из аккаунта?", "Hisobdan chiqilsinmi?"), tt("Чтобы войти снова, понадобится пароль.", "Qayta kirish uchun parol kerak bo'ladi."), [
      stay, { text: tt("Выйти", "Chiqish"), style: "destructive", onPress: signOut },
    ]);
    return;
  }
  const what = [
    total > 0 && tt(`Ещё не отправлено: ${words}. Это уйдёт, только когда вы снова войдёте на этом телефоне — лучше дождитесь связи.`, `Hali yuborilmagan: ${words}. Bular faqat shu telefonda qayta kirganingizda yuboriladi — yaxshisi, aloqani kuting.`),
    refused > 0 && tt(`Сервер не принял: ${refused}. Посмотрите их перед выходом.`, `Server qabul qilmadi: ${refused} ta. Chiqishdan oldin ko'rib chiqing.`),
  ].filter(Boolean).join("\n\n");
  Alert.alert(tt("Не всё отправлено", "Hammasi yuborilmagan"), what, [
    stay, { text: tt("Всё равно выйти", "Baribir chiqish"), style: "destructive", onPress: signOut },
  ]);
}
