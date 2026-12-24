import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { lockIfIdle, noteLeft } from "../lib/idle-lock";
import { useAuthStore } from "../store/auth";

/**
 * Запереть экран после долгого простоя.
 *
 * Хук только ставит признак блокировки; спрашивает отпечаток и снимает её
 * LockScreen. Разделение намеренное: попытка подтверждения должна быть
 * повторяемой, а хук срабатывает один раз на возвращение из фона.
 *
 * Чего этот хук больше НЕ делает — так это не выходит из аккаунта. Неудачное
 * подтверждение оставляет сессию нетронутой: человек остаётся заблокированным
 * и может попробовать снова. Выход есть, но только кнопкой, которую нажимают
 * осознанно.
 */
export function useAutoLock() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const appState = useRef<AppStateStatus>(AppState.currentState);

  useEffect(() => {
    if (!isAuthenticated) return;
    // «Активно» телефон мог сообщить, пока слушать было некому.
    void lockIfIdle();
    const sub = AppState.addEventListener("change", async (nextState) => {
      const prev = appState.current;
      appState.current = nextState;
      if (prev === "active" && nextState !== "active") await noteLeft();
      if (prev !== "active" && nextState === "active") await lockIfIdle();
    });
    return () => sub.remove();
  }, [isAuthenticated]);
}
