import { useState } from "react";
import { useAnimatedReaction, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

/** Сдвинули меньше — список ещё сверху: палец дрогнул, а не листал. */
const TOP_PX = 24;

/**
 * То, от чего зависит порядок строк, — новым становится, только когда список сверху.
 *
 * Место ищется до полуминуты, и найденное переставляло магазины прямо перед глазами:
 * человек листал районы, а с той же середины продолжался уже другой список. Теперь,
 * пока он пролистан, порядок прежний; снова сверху — сам долистал, нажал вкладку — новый.
 *
 * @param y Прокрутка списка (useScrollBar).
 * @param fresh Последнее найденное.
 * @param own Что выбрал сам человек: чип, поиск. Сменилось оно — список и так другой, ждать нечего.
 */
export function useHeldWhileScrolled<T>(y: SharedValue<number>, fresh: T, own: string): T {
  const [top, setTop] = useState(true);
  useAnimatedReaction(() => y.get() < TOP_PX, (now, was) => {
    if (now !== was) scheduleOnRN(setTop, now);
  });
  const [held, setHeld] = useState({ value: fresh, own });
  const same = held.own === own;
  if ((top || !same) && !(same && Object.is(held.value, fresh))) setHeld({ value: fresh, own });
  return held.value;
}
