/**
 * Кнопки набранного товара остаются над плашкой «1 товар → Далее».
 *
 * Плашка выезжает вместе с первым «+» и на телефоне пониже ложилась прямо на
 * «− 1 +» этого же товара: второй ящик набрать было нечем, пока список не
 * подвинешь. Теперь он подвигается сам и ровно на столько, сколько накрыло.
 */
import { createContext, useCallback, useEffect, useRef, type RefObject } from "react";
import type { FlatList, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { Spacing } from "../../theme";

type Box = RefObject<View | null>;

/** Набору передаёт список; в строках собранного заказа плашки нет — и делать нечего. */
export const KeepInSight = createContext<(box: Box) => void>(() => {});

/** Плашка и «− 1 +» встают на место чуть позже, чем появились. */
const SETTLED_MS = 80;

export function useKeepInSight<T>(list: RefObject<FlatList<T> | null>, y: SharedValue<number>, /** Сколько снизу занято плашкой вместе с воздухом над ней. */ room: number) {
  const taken = useRef(room);
  useEffect(() => { taken.current = room; }, [room]);
  return useCallback((box: Box) => {
    setTimeout(() => {
      const frame = list.current?.getNativeScrollRef() as View | null | undefined;
      frame?.measureInWindow((_x, top, _w, height) => box.current?.measureInWindow((_bx, at, _bw, tall) => {
        const under = at + tall - (top + height - taken.current);
        // Воздух над плашкой — ещё не под ней.
        if (under > Spacing.md) list.current?.scrollToOffset({ offset: y.get() + under, animated: true });
      }));
    }, SETTLED_MS);
  }, [list, y]);
}
