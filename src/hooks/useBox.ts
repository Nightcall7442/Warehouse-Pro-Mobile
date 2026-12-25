/**
 * Где стоит и какого размера.
 *
 * Одному onLayout верить нельзя. Пока на экране что-то едет, Android собирает
 * экран со второй попытки, и сообщение о размере при этом теряется: размер
 * верный, просто о нём никто не говорит. Шторка тогда оставалась за краем, а её
 * прозрачная завеса съедала следующее нажатие; «Новый заказ» стоял невидимым.
 *
 * Поэтому размер ещё и спрашивается — сразу после сборки, в том же кадре.
 * Шторке нужен late: спросить через миг. Поедь она раньше, чем телефон её
 * нарисовал, — на слабом телефоне выскочила бы уже с середины пути.
 */
import { useLayoutEffect, useRef, type RefObject } from "react";
import type { LayoutChangeEvent, LayoutRectangle } from "react-native";

interface Measurable { measure?: (then: (x: number, y: number, width: number, height: number) => void) => void }

const LATE_MS = 80;
/** Нули в ответ — экран ещё скрыт. Дальше не спрашиваем: покажут — скажет onLayout. */
const TRIES = 3;

export function useBox(node: RefObject<unknown>, onBox: (box: LayoutRectangle) => void, late = false) {
  const told = useRef(false);
  const asked = useRef(0);
  const tell = (box: LayoutRectangle) => { told.current = true; onBox(box); };

  useLayoutEffect(() => {
    if (told.current || asked.current >= TRIES) return;
    const ask = () => {
      asked.current++;
      (node.current as Measurable | null)?.measure?.((x, y, width, height) => {
        if (!told.current && width > 0 && height > 0) tell({ x, y, width, height });
      });
    };
    if (!late) { ask(); return; }
    const timer = setTimeout(ask, LATE_MS);
    return () => clearTimeout(timer);
  });

  return (e: LayoutChangeEvent) => tell(e.nativeEvent.layout);
}
