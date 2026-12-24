/** Ряд быстрых переходов: цветной знак и слово под ним, как на главной банка. */
import React from "react";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, soft } from "../../theme";
import { TileRow, type Tile } from "../kit/Tiles";

export type QuickTile = Tile;

export function QuickTiles({ items }: { items: readonly QuickTile[] }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  return <TileRow items={items} style={{ paddingVertical: Spacing.md, paddingHorizontal: Spacing.xs, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: colors.bg.card, ...soft(isDark).raised }} />;
}
