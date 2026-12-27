/**
 * Заставка уходит, когда первый экран под ней уже собран.
 *
 * Раньше её снимали в тот же миг, когда экран только начинал собираться. Телефон
 * послабее в это время занят, Android не дожидается приложения и убирает
 * заставку сам — а своё движение, если его прервать, бросает на полпути: окно
 * остаётся ниже на 20 точек, и нажатия приходятся мимо кнопок. Так было на
 * эмуляторе в обоих прогонах.
 */
import { useEffect } from "react";
import * as SplashScreen from "expo-splash-screen";
import { afterDrawn } from "./useDrawn";

export function useSplash(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    return afterDrawn(() => { SplashScreen.hideAsync().catch(() => {}); });
  }, [ready]);
}
