import { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";

/** Прокрутка экрана: y — для полосы и кнопок, onScroll — в список (Animated.ScrollView / Animated.FlatList). */
export function useScrollBar() {
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler(e => { y.set(e.contentOffset.y); });
  return { y, onScroll };
}
