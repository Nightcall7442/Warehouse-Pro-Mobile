import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";
import { useSharedValue, withTiming } from "react-native-reanimated";
import { EASE_OUT } from "../lib/motion";

/**
 * Клавиатура: её высота и плавный подъём того, что стоит у нижнего края.
 *
 * height — для раскладки (сколько места осталось), lift — для сдвига в потоке
 * интерфейса. На Android высота приходит без системной полосы внизу, и её
 * добавляет тот, кто двигается: полоса уже учтена в его отступе.
 */
export function useKeyboardLift() {
  // Открыли поверх клавиатуры: о том, что она уже стоит, события не будет.
  const [first] = useState(() => Keyboard.metrics?.()?.height ?? 0);
  const [height, setHeight] = useState(first);
  const lift = useSharedValue(first);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const move = (to: number, duration: number) => {
      setHeight(to);
      lift.set(withTiming(to, { duration: duration || 200, easing: EASE_OUT }));
    };
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", e => move(e.endCoordinates.height, e.duration));
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", e => move(0, e?.duration ?? 0));
    return () => { show.remove(); hide.remove(); };
  }, [lift]);
  return { height, lift };
}
