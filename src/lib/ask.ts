/**
 * Вопрос и предупреждение, которые закрывают рукой: «Отменить заказ?»,
 * «Заказ НЕ сохранён».
 *
 * На Android их показывало системное окно: серый квадрат с кнопками ЗАГЛАВНЫМИ
 * буквами, на каждой оболочке свой, и в тёмной теме светлый. Теперь это шторка
 * приложения (components/kit/AskHost). На iPhone окно остаётся системным: там
 * оно родное, а страницы-карточки лежат выше нашего корня.
 *
 * Системным оно остаётся и под замком: LockScreen стоит в своём окне, и вопрос
 * «Выйти из аккаунта?» лёг бы под него. И там, где корня нет, — экран в тесте.
 */
import { Alert, Keyboard, Platform, type AlertButton } from "react-native";
import type Feather from "@expo/vector-icons/Feather";
import { create } from "zustand";
import { tt } from "../i18n";
import { useLockStore } from "../store/lock";

/** Значок виден, когда кнопки стоят столбиком: «Сделать фото», «Выбрать из галереи». */
export interface AskButton extends AlertButton { icon?: keyof typeof Feather.glyphMap }

export interface Question {
  id: number;
  title: string;
  text?: string;
  buttons: readonly AskButton[];
  /** Ответили: шторка уезжает, второе нажатие уже ничего не значит. */
  answered: boolean;
}

interface Asking { mounted: boolean; list: readonly Question[] }

/** Очередь: два предупреждения подряд не ложатся друг на друга, второе ждёт ответа на первое. */
export const useQuestions = create<Asking>(() => ({ mounted: false, list: [] }));

let last = 0;

/** Без кнопок — «Понятно»: предупреждение, у которого нет выбора. */
export function ask(title: string, text?: string, choice?: AskButton[]): void {
  const buttons = choice?.length ? choice : [{ text: tt("Понятно", "Tushunarli") }];
  const { mounted, list } = useQuestions.getState();
  if (Platform.OS === "ios" || !mounted || useLockStore.getState().locked) { Alert.alert(title, text, buttons); return; }
  // Кнопку нажали дважды, пока шторка выезжала: спрашивать второй раз не о чем.
  if (list.some(q => !q.answered && q.title === title && q.text === text)) return;
  Keyboard.dismiss();
  useQuestions.setState({ list: [...list, { id: ++last, title, text, buttons, answered: false }] });
}

/** Ответ — один. Без кнопки — просто закрыли. */
export function answer(id: number, button?: AskButton): void {
  const { list } = useQuestions.getState();
  if (!list.some(q => q.id === id && !q.answered)) return;
  useQuestions.setState({ list: list.map(q => (q.id === id ? { ...q, answered: true } : q)) });
  (button?.onPress as (() => void) | undefined)?.();
}

/** Шторка уехала: очередь следующего. */
export const forget = (id: number): void => useQuestions.setState(s => ({ list: s.list.filter(q => q.id !== id) }));
