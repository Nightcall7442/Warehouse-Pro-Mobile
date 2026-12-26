#!/usr/bin/env node
/**
 * Узбекские буквы для Manrope: Ғғ, Ққ, Ҳҳ и апостроф ʻ.
 *
 *   node scripts/fonts/uzbek-letters.mjs
 *
 * Их в шрифте нет, и телефон подставлял свои: в «Хонқа» и «Ҳазорасп» одна буква
 * стояла другим рисунком, а в жирном — ещё и тоньше соседей. Рисуем из того, что
 * в Manrope есть: Қ и Ҳ — это К и Х с хвостом от Ц, Ғ — это Г с чертой. Лицензия
 * (assets/fonts/OFL.txt) менять шрифт разрешает.
 *
 * Готовые файлы лежат в assets/fonts. Запускать заново — только если обновили
 * пакет @expo-google-fonts/manrope или поправили рисунок.
 */
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { read, write } from "./ttf.mjs";

const at = path => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const code = letter => letter.codePointAt(0);
const xs = points => points.map(p => p.x), ys = points => points.map(p => p.y);

/** Хвост буквы Ц: насколько широк, глубок и какой толщины полка, на которой он висит. */
function tailOf(contour) {
  const right = Math.max(...xs(contour)), low = Math.min(...ys(contour));
  return {
    wide: right - Math.min(...xs(contour.filter(p => p.y === low))), deep: -low, right,
    shelf: Math.min(...ys(contour.filter(p => p.x === right && p.y > 0))),
  };
}

/** Приделать хвост к правой ножке. */
function tailed([contour, ...rest], { wide, deep, shelf }) {
  const feet = contour.map((p, i) => ({ ...p, i })).filter(p => p.y === 0);
  const foot = feet.reduce((a, b) => (b.x > a.x ? b : a)), above = contour[(foot.i + contour.length - 1) % contour.length];
  const right = foot.x + Math.round(wide / 2);
  const joint = Math.round(foot.x + (above.x - foot.x) * (shelf / above.y));
  const tail = [[joint, shelf], [right, shelf], [right, -deep], [right - wide, -deep], [right - wide, 0]].map(([x, y]) => ({ x, y, on: true }));
  return { contours: [[...contour.slice(0, foot.i), ...tail, ...contour.slice(foot.i + 1)], ...rest], right };
}

/** Перечеркнуть ножку Г; middle — на какой доле высоты. */
function crossed(contours, middle) {
  const points = contours.flat(), top = Math.max(...ys(points)), left = Math.min(...xs(points)), arm = Math.max(...xs(points));
  const stem = Math.max(...xs(points.filter(p => p.y === 0))), under = Math.max(...ys(points.filter(p => p.y < top)));
  const thick = Math.round((top - under) * 0.96), low = Math.round(top * middle - thick / 2), from = left - 125, to = stem + Math.round((arm - stem) * 0.56);
  return [...contours, [[from, low], [from, low + thick], [to, low + thick], [to, low]].map(([x, y]) => ({ x, y, on: true }))];
}

mkdirSync(at("assets/fonts"), { recursive: true });
for (const weight of ["400Regular", "500Medium", "600SemiBold", "700Bold", "800ExtraBold"]) {
  const font = read(at(`node_modules/@expo-google-fonts/manrope/${weight}/Manrope_${weight}.ttf`));
  const shape = letter => font.outline(font.map.get(code(letter))), step = letter => font.advance(font.map.get(code(letter)));
  const letters = [
    ...[["Қ", "К", "Ц"], ["қ", "к", "ц"], ["Ҳ", "Х", "Ц"], ["ҳ", "х", "ц"]].map(([letter, base, sample]) => {
      const tail = tailOf(shape(sample)[0]), { contours, right } = tailed(shape(base), tail);
      return { code: code(letter), contours, advance: right + step(sample) - tail.right };
    }),
    ...[["Ғ", "Г", 0.48], ["ғ", "г", 0.45]].map(([letter, base, middle]) => ({ code: code(letter), contours: crossed(shape(base), middle), advance: step(base) })),
  ].sort((a, b) => a.code - b.code);
  write(font, { letters, same: [[0x2bb, code("‘")], [0x2bc, code("’")]] }, at(`assets/fonts/ManropeUz_${weight}.ttf`));
}
