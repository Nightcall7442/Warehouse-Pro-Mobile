/**
 * Заставка уходит, когда первый экран под ней уже собран.
 *
 * Раньше её снимали в тот же миг, когда экран только начинал собираться. Телефон
 * послабее в это время занят, Android не дожидается приложения и убирает
 * заставку сам — а своё движение, если его прервать, бросает на полпути: окно
 * остаётся ниже на 20 точек, и нажатия приходятся мимо кнопок. Так было на
 * эмуляторе в обоих прогонах.
 *
 * Два кадра: в первом телефон собирает экран, во втором он уже стоит.
 */
import { useEffect } from "react";
import * as SplashScreen from "expo-splash-screen";

export function useSplash(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    let next = 0;
    const first = requestAnimationFrame(() => {
      next = requestAnimationFrame(() => { SplashScreen.hideAsync().catch(() => {}); });
    });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(next); };
  }, [ready]);
}
