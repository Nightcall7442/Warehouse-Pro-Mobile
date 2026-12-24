/** Цвета общих частей под тему. */
import { createContext, useContext } from "react";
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

/** Часть стоит не на карточке, а прямо на подложке: на окне, на нижней полосе. */
export const OnBackdrop = createContext(false);

/**
 * Тихая заливка: номер точки, плашка «План», кнопка «Отклонить». В светлой теме
 * карточка белая, а подложка окна серая: одна и та же заливка на чём-то из них
 * пропадала, и «Не сейчас» читалось надписью, а не кнопкой.
 */
export function useWell(): string {
  const isDark = useThemeStore(s => s.isDark);
  const colors = useThemeColors();
  const bare = useContext(OnBackdrop);
  return isDark || bare ? colors.bg.elevated : colors.bg.secondary;
}
