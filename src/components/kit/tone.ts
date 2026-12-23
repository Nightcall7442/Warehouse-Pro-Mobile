/** Цвета общих частей под тему. */
import { useThemeColors, useThemeStore } from "../../store/theme";
import { KpiColors, KpiColorsDark } from "../../theme";

export type Tone = keyof typeof KpiColors | "brand";

/** Цвет тона под тему: на тёмном холсте — светлее, иначе значок тонет. */
export function useTone(tone: Tone): string {
  const isDark = useThemeStore(s => s.isDark);
  const colors = useThemeColors();
  if (tone === "brand") return colors.accent.primary;
  return (isDark ? KpiColorsDark : KpiColors)[tone];
}

/**
 * Тихая заливка поверх карточки: номер точки, плашка «План». В светлой теме
 * карточка и bg.elevated одного цвета — белое на белом не видно.
 */
export function useWell(): string {
  const isDark = useThemeStore(s => s.isDark);
  const colors = useThemeColors();
  return isDark ? colors.bg.elevated : colors.bg.secondary;
}
