import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { dayKey } from "../lib/dates";

/**
 * Сегодняшнее число по часам телефона. Само сменится в полночь и при
 * возвращении в приложение.
 *
 * Вкладки не размонтируются, а телефон на ночь не выключают: утром «Мой день»
 * и «План» открывались на вчерашнем маршруте.
 */
export function useToday(): string {
  const [day, setDay] = useState(() => dayKey(new Date()));
  useEffect(() => {
    const check = () => setDay(dayKey(new Date()));
    const sub = AppState.addEventListener("change", state => { if (state === "active") check(); });
    const timer = setInterval(check, 60_000);
    return () => { sub.remove(); clearInterval(timer); };
  }, []);
  return day;
}
