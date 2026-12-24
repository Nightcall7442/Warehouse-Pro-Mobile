import { useReducedMotion } from "react-native-reanimated";
import { APPEAR_MS, CSS_EASE_OUT } from "../lib/motion";

const FORWARD = { from: { opacity: 0, transform: [{ translateX: 40 }] }, to: { opacity: 1, transform: [{ translateX: 0 }] } };
const BACK = { from: { opacity: 0.4, transform: [{ translateX: -24 }] }, to: { opacity: 1, transform: [{ translateX: 0 }] } };

/** Как въезжает шаг: вперёд — справа, назад — слева; 0 или выключенные анимации — никак. */
export function useStepMotion(dir: -1 | 0 | 1) {
  const reduced = useReducedMotion();
  return dir !== 0 && !reduced
    ? { animationName: dir > 0 ? FORWARD : BACK, animationDuration: APPEAR_MS, animationTimingFunction: CSS_EASE_OUT, animationFillMode: "backwards" as const }
    : null;
}
