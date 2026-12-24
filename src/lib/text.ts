/** Куски подписи через точку: пустые выпадают вместе со своим разделителем. */
export const dots = (...parts: readonly (string | number | null | undefined | false)[]): string =>
  parts.filter(p => p !== null && p !== undefined && p !== false && p !== "").join(" · ");

/** Сумма в тексте сервера — одним куском: «3 650» на одной строке и «000 сум» на другой читаются как два числа. */
export const whole = (text: string): string => text.replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u00A0").replace(/(\d) (?=(?:сум|so'm)(?![\p{L}]))/gu, "$1\u00A0"); // i18n-ignore: разбор
