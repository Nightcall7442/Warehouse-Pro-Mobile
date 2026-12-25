/**
 * Клавиатура уходит раньше поля.
 *
 * Поле, убранное с экрана вместе со своим шагом или шторкой, клавиатуру за
 * собой не закрывает: Android держал её поверх карточки — без поля и на
 * пол-экрана, пока не нажмут системное «назад». Поэтому сначала прячем её, а
 * поле убираем мигом позже, когда телефон просьбу уже услышал.
 */
import { Keyboard, TextInput } from "react-native";

/** Глазом не заметно, а просьба до системы дошла. */
const HEARD_MS = 60;

let waiting = false;

export function afterKeyboard(go: () => void): void {
  // Второе касание в тот же миг — не вторая отправка.
  if (waiting) return;
  if (!TextInput.State.currentlyFocusedInput?.()) { go(); return; }
  waiting = true;
  Keyboard.dismiss();
  setTimeout(() => { waiting = false; go(); }, HEARD_MS);
}
