import { useCallback, useRef } from "react";
import { useNavigation, usePreventRemove } from "expo-router/react-navigation";
import { useT } from "../i18n";
import { ask } from "../lib/ask";

/**
 * Уход с формы, в которой что-то есть, — с вопросом.
 *
 * Спрашивала только кнопка на экране, а системная «назад» на Android и
 * смахивание на iPhone закрывали форму молча: анкета, набранная при живом
 * разговоре с хозяином магазина, пропадала одним касанием. Здесь ловится любой
 * уход, кнопка на экране просто зовёт router.back().
 *
 * Возвращает «ухожу сам»: сохранено — закрывать без вопроса.
 *
 * @param onLeave Человек решил бросить набранное.
 */
export function useLeaveGuard(dirty: boolean, words?: { title: string; text: string }, onLeave?: () => void): () => void {
  const t = useT();
  const navigation = useNavigation();
  const done = useRef(false);
  usePreventRemove(dirty, ({ data }) => {
    const go = () => navigation.dispatch(data.action);
    if (done.current) { go(); return; }
    ask(
      words?.title ?? t("Выйти без сохранения?", "Saqlamasdan chiqilsinmi?"),
      words?.text ?? t("Заполненное пропадёт.", "Kiritilganlar yo'qoladi."),
      [
        { text: t("Остаться", "Qolish"), style: "cancel" },
        { text: t("Выйти", "Chiqish"), style: "destructive", onPress: () => { onLeave?.(); go(); } },
      ],
    );
  });
  return useCallback(() => { done.current = true; }, []);
}
