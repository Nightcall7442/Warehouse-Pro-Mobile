import { useWindowDimensions } from "react-native";

/**
 * Шире этого — планшет или раскрытый складной телефон. Строка во весь такой
 * экран не читается: имя у левого края, сумма у правого. Содержимое стоит
 * колонкой посередине (app/_layout.tsx), шторки — той же ширины.
 */
export const CONTENT_MAX = 640;

/** Ширина колонки, в которой стоит экран. */
export function useContentWidth(): number {
  return Math.min(useWindowDimensions().width, CONTENT_MAX);
}
