import { useCallback, useState } from "react";
import { afterKeyboard } from "../lib/keyboard";
import { useHardwareBack } from "./useHardwareBack";
import { useSwipeBack } from "./useSwipeBack";

/**
 * Шаги внутри экрана складываются в след, как страницы: «назад» ведёт туда,
 * откуда пришли, а с первого шага — закрывает экран. Поиск пройденного шага
 * остаётся под следующим, поэтому клавиатуру он за собой не тянет.
 *
 * @param first С какого шага начать; весь след — если экран открывают там, где его закрыл телефон.
 */
export function useSteps<T extends string>(first: () => T | T[], leave: () => void) {
  const [{ steps, dir }, setTrail] = useState<{ steps: T[]; dir: -1 | 0 | 1 }>(() => ({ steps: [first()].flat() as T[], dir: 0 }));
  /** Шаг уже пройден — вернуться к нему, нет — встать дальше. */
  const go = useCallback((step: T) => afterKeyboard(() => setTrail(was => {
    const at = was.steps.indexOf(step);
    return at < 0 ? { steps: [...was.steps, step], dir: 1 } : { steps: was.steps.slice(0, at + 1), dir: -1 };
  })), []);
  const inner = steps.length > 1;
  const back = () => { if (inner) setTrail(was => ({ steps: was.steps.slice(0, -1), dir: -1 })); else leave(); };
  // «Назад» на телефоне — как стрелка: на шаг назад, а не вон с экрана.
  useHardwareBack(inner, back);
  useSwipeBack(!inner);
  return { steps, dir, go, back };
}
