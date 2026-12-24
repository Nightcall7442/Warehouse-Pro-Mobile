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

export type StateTone = "success" | "warning" | "danger" | "info" | "indigo" | "brand" | "muted";

/** Подложка и слово состояния: «Посещён», «Доставлен». */
export function useStateTone(tone: StateTone): readonly [bg: string, ink: string] {
  const colors = useThemeColors();
  const indigo = useTone("indigo");
  const well = useWell();
  return tone === "brand" ? [colors.brand.primaryDim, colors.accent.primary]
    : tone === "muted" ? [well, colors.text.secondary]
    : tone === "indigo" ? [indigo + "26", indigo]
    : [colors.status[`${tone}Dim`], colors.status[`${tone}Ink`]];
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
