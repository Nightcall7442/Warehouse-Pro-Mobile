/** Куски подписи через точку: пустые выпадают вместе со своим разделителем. */
export const dots = (...parts: readonly (string | number | null | undefined | false)[]): string =>
  parts.filter(p => p !== null && p !== undefined && p !== false && p !== "").join(" · ");
