import { useEffect, useRef } from "react";
import { BackHandler, Platform } from "react-native";
import { useScreenFocused } from "./useScreenFocused";

/**
 * Системная «назад» на Android делает то же, что стрелка на экране.
 *
 * На втором шаге заказа стрелка вела на первый, а кнопка телефона закрывала
 * заказ целиком. Пока active — экран не закрывается, зовётся onBack.
 */
export function useHardwareBack(active: boolean, onBack: () => void): void {
  const focused = useScreenFocused();
  const run = useRef(onBack);
  useEffect(() => { run.current = onBack; });
  useEffect(() => {
    if (Platform.OS !== "android" || !active || !focused) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { run.current(); return true; });
    return () => sub.remove();
  }, [active, focused]);
}
