import { useCallback, useEffect, useRef } from "react";

/** Столько палец ещё летит к строке, которую человек видел до перестановки. */
export const IN_FLIGHT_MS = 400;

/**
 * Стоял ли список, пока палец к нему летел. Сдвинулся сам — касание, начатое до
 * этого, не считается.
 *
 * Место находится через секунды, и магазины встают по близости; живой список сменяет
 * отложенный; у товаров появляется «в прошлый раз». Кто в этот миг жал на строку,
 * попадал в соседнюю, а это заказ не тому магазину и не тот товар. Нажать ещё раз
 * проще, чем заметить чужое имя.
 *
 * @param sign Что стоит на экране, строкой. Из пустого — первый показ: ничего не двигалось.
 * @param own Что выбрал сам человек: поиск, вкладка. Сменилось оно — список сдвинул он.
 */
export function useSteady(sign: string, own: string): () => boolean {
  const shown = useRef({ sign, own });
  const movedAt = useRef(0);
  useEffect(() => {
    const was = shown.current;
    if (was.sign && was.sign !== sign && was.own === own) movedAt.current = Date.now();
    shown.current = { sign, own };
  }, [sign, own]);
  return useCallback(() => {
    const passed = Date.now() - movedAt.current;
    // Часы перевели назад — до прежнего мига можно ждать и сутки, а кнопки всё молчали бы.
    return passed < 0 || passed >= IN_FLIGHT_MS;
  }, []);
}

/** То же действие, но не от касания, начатого до перестановки. */
export const unlessMoved = (still: () => boolean) =>
  <A extends unknown[]>(act: (...args: A) => void) => (...args: A): void => { if (still()) act(...args); };
