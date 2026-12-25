/**
 * Поиск по списку, который уже на экране.
 *
 * Узбекские oʻ и gʻ пишут кто чем: ' с клавиатуры компьютера, ʻ с узбекской
 * раскладки телефона, ’ вставляет сам айфон. Для глаза «Do'kon» и «Doʻkon» —
 * одно слово, для сравнения строк — разные, и магазин не находился. «Ё» и «е»
 * — та же история, а пробел в конце ставит сама клавиатура после подсказки.
 *
 * Сервер и сайт сравнивают так же (contracts/search-text.ts).
 */
const APOSTROPHES = /['’‘ʻʼ`´]/g;

const fold = (text: string): string =>
  text.toLowerCase().replace(APOSTROPHES, "'").replace(/ё/g, "е").replace(/\s+/g, " ").trim(); // i18n-ignore: буквы, а не надпись

/** `const hit = finder(search); list.filter(x => hit(x.name, x.address))` — пустая строка подходит под всё. */
export function finder(query: string): (...fields: (string | null | undefined)[]) => boolean {
  const q = fold(query);
  return (...fields) => q === "" || fields.some(f => !!f && fold(f).includes(q));
}
