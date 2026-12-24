import { useCallback, useRef } from "react";
import { Alert } from "react-native";
import { useNavigation, usePreventRemove } from "expo-router/react-navigation";
import { useT } from "../i18n";

/**
 * Уход с формы, в которой что-то есть, — с вопросом.
 *
 * Спрашивала только кнопка на экране, а системная «назад» на Android и
 * смахивание на iPhone закрывали форму молча: анкета, набранная при живом
 * разговоре с хозяином магазина, пропадала одним касанием. Здесь ловится любой
 * уход, кнопка на экране просто зовёт router.back().
 *
 * Возвращает «ухожу сам»: сохранено — закрывать без вопроса.
 */
export function useLeaveGuard(dirty: boolean, words?: { title: string; text: string }): () => void {
  const t = useT();
  const navigation = useNavigation();
  const done = useRef(false);
  usePreventRemove(dirty, ({ data }) => {
    const go = () => navigation.dispatch(data.action);
    if (done.current) { go(); return; }
    Alert.alert(
      words?.title ?? t("Выйти без сохранения?", "Saqlamasdan chiqilsinmi?"),
      words?.text ?? t("Заполненное пропадёт.", "Kiritilganlar yo'qoladi."),
      [
        { text: t("Остаться", "Qolish"), style: "cancel" },
        { text: t("Выйти", "Chiqish"), style: "destructive", onPress: go },
      ],
    );
  });
  return useCallback(() => { done.current = true; }, []);
}
