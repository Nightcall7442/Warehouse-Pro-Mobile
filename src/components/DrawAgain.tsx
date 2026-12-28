import { useEffect, useLayoutEffect, useState } from "react";
import { View } from "react-native";
import { emptyChange, whenCalm } from "../lib/draw-again";

/**
 * Пустая перемена экрана: глазу не видна, а телефон сверяет с ней весь экран и
 * возвращает на место то, что потерял (lib/draw-again).
 */
export function DrawAgain() {
  const [turn, setTurn] = useState(0);
  useEffect(() => whenCalm(() => setTurn(n => n + 1)), []);
  // Раньше, чем React скажет о перемене: иначе за пустой пошла бы ещё одна.
  useLayoutEffect(() => { if (turn > 0) emptyChange(); }, [turn]);
  return <View style={{ position: "absolute", width: 0, height: 0, top: turn % 2 }} />;
}
