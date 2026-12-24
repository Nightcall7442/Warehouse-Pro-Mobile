/**
 * Приметная плашка магазина без фотографии — тот же цвет, что на сайте.
 *
 * Цвет выводится из номера точки (web: src/lib/shop-avatar.ts, числа те же):
 * «мой Анжир — зелёный» верно и в телефоне агента, и у оператора за столом.
 * Поверх — инициалы названия.
 */
const TILES: readonly (readonly [string, string])[] = [
  ["#5b6d8a", "#3f4d63"],
  ["#3a9a8a", "#2b7468"],
  ["#c06080", "#94465f"],
  ["#c49530", "#946f22"],
  ["#7a6db5", "#5b5189"],
  ["#3a9ab5", "#2b7488"],
  ["#5f9a4a", "#477538"],
  ["#b5643a", "#8a4a2b"],
];

/** Устойчивый разброс: подряд идущие номера не дают радугу по порядку заведения. */
export function shopTile(id: number): readonly [string, string] {
  const mixed = Math.abs(Math.imul(id, 2654435761)) >>> 0;
  return TILES[mixed % TILES.length];
}

/** Одна-две буквы названия; кавычки и точки не в счёт. Букв нет — пусто. */
export function shopInitials(name: string): string {
  const words = name
    .split(/[\s,./\\-]+/)
    .map(w => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
