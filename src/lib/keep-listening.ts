/**
 * Приложение подняла точка, а не человек.
 *
 * Android закрывает приложение, когда ему нужны память или заряд, а следующая
 * точка запускает наш код снова — уже без окна. Через две секунды после конца
 * задачи expo-task-manager забывает, кому отдавать следующие: окна нет, код
 * сейчас закроют. Но открыли приложение за это время — код остаётся жить вместе с
 * окном, а точек больше не видит. Переключатель горит, карта у руководителя
 * пустая, и так, пока Android не закроет приложение ещё раз
 * (github.com/expo/expo/issues/50060).
 *
 * Пока не закончена хоть одна задача, библиотека никого не забывает. Поэтому код,
 * поднятый точкой, первую свою задачу так и не заканчивает. Обычному запуску это
 * ни к чему: с незаконченной задачей часы приложения идут и в кармане, а это заряд.
 *
 * Совсем убрать это можно только в родной части, вместе с новым APK.
 */
import { Platform, TurboModuleRegistry, type TurboModule } from "react-native";

interface Phone extends TurboModule {
  getCurrentAppState: (answer: (now: { app_state: string }) => void, failed: () => void) => void;
}

let alone = false;
let kept = false;

/**
 * Открыто ли окно прямо сейчас. Спрашивается у телефона: AppState.currentState,
 * пока код запускается, ещё помнит прежнее — и у человека, открывшего приложение,
 * тоже бывает «background».
 */
export function lookForWindow(): void {
  if (Platform.OS !== "android") return;
  TurboModuleRegistry.get<Phone>("AppState")?.getCurrentAppState(now => { alone = now.app_state !== "active"; }, () => {});
}

/** Последнее, чего ждёт каждая задача: отпускает сразу — кроме той одной, которую заканчивать нельзя. */
export function keepListening(): Promise<void> {
  if (!alone || kept) return Promise.resolve();
  kept = true;
  return new Promise(() => {});
}
