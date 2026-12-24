import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { useScreenFocused } from "./useScreenFocused";

/**
 * Закрыть экран, когда дело сделано.
 *
 * Ответ сервера приходит через секунды, а человек за это время мог уйти сам или
 * открыть поверх уведомление. router.back() закрывал то, что он видит сейчас, —
 * чужой экран. Здесь: ушёл — закрывать нечего, открыл поверх — закроется, когда
 * он вернётся.
 */
export function useCloseScreen(): () => void {
  const router = useRouter();
  const focused = useScreenFocused();
  const [done, setDone] = useState(false);
  const closed = useRef(false);
  useEffect(() => {
    if (!done || !focused || closed.current) return;
    closed.current = true;
    router.back();
  }, [done, focused, router]);
  return useCallback(() => setDone(true), []);
}
