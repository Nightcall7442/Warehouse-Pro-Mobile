import { tt } from "../i18n";
import { ask } from "./ask";

/**
 * Убрать из очереди — значит выбросить сделанное: заказ, который приняли у
 * прилавка, визит, который был. Поэтому сначала вопрос.
 */
export function confirmDiscard(what: string, onConfirm: () => void): void {
  ask(
    tt("Удалить из очереди?", "Navbatdan o'chirasizmi?"),
    tt(`${what} не будет отправлено на сервер. Отменить это действие нельзя.`, `${what} serverga yuborilmaydi. Bu amalni qaytarib bo'lmaydi.`),
    [
      { text: tt("Отмена", "Bekor"), style: "cancel" },
      { text: tt("Удалить", "O'chirish"), style: "destructive", onPress: onConfirm },
    ],
  );
}
