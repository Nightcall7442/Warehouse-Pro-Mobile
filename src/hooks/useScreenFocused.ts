import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";

/**
 * Экран сейчас открыт. Вкладки не размонтируются: опрос раз в минуту без этой
 * проверки тикал бы до вечера и с чужой вкладки — за счёт человека.
 */
export function useScreenFocused(): boolean {
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  return focused;
}
