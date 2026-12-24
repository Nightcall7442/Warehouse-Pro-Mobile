import { useEffect } from "react";
import { useNavigation } from "expo-router/react-navigation";

/**
 * Можно ли закрыть экран, смахнув от края (iPhone).
 *
 * На внутреннем шаге смахивание закрывало бы весь экран, а человек хотел на шаг
 * назад. Стрелка и системная «назад» на Android ведут по шагам сами.
 */
export function useSwipeBack(allowed: boolean): void {
  const navigation = useNavigation();
  useEffect(() => { navigation.setOptions({ gestureEnabled: allowed } as object); }, [navigation, allowed]);
}
