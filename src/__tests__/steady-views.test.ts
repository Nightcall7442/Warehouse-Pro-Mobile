/**
 * Экран под шторкой не пересобирается.
 *
 * ── Что было ──────────────────────────────────────────────────────────
 *
 * Простой View Android не создаёт вовсе: его детей рисует ближайший настоящий
 * предок. Но стоит появиться признаку вроде «вслух не читать», «не нажимать»
 * или прозрачности — View создаётся, и всё, что в нём лежит, снимается с экрана
 * и ставится заново внутрь; пропал признак — снова. Так было с корнем: на каждую
 * шторку, и открытую и закрытую, всё приложение уходило из окна и возвращалось.
 * Ни тесты, ни браузер этого не видят — это есть только у телефона.
 *
 * collapsable={false} — «этот View есть всегда». Так же берегутся react-navigation
 * и reanimated.
 *
 * Нарочная поломка: убрать collapsable из UnderSheet в app/_layout.tsx.
 */
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

const ROOT = join(__dirname, "..", "..");
const sources = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return name.startsWith("__") ? [] : sources(path);
  return name.endsWith(".tsx") ? [path] : [];
});

/** Открывающие теги View — от «<View» до своей «>»: стрелки и сравнения внутри скобок не в счёт. */
function viewTags(code: string): string[] {
  const tags: string[] = [];
  for (let from = code.search(/<View\s/); from >= 0;) {
    let depth = 0, end = from;
    for (; end < code.length; end++) {
      if (code[end] === "{") depth++;
      else if (code[end] === "}") depth--;
      else if (code[end] === ">" && depth === 0) break;
    }
    tags.push(code.slice(from, end + 1));
    const next = code.slice(end).search(/<View\s/);
    from = next < 0 ? -1 : end + next;
  }
  return tags;
}

/** Признак, который бывает и не бывает: от него зависит, есть ли View у Android. */
const COMES_AND_GOES = /\b(pointerEvents|importantForAccessibility|aria-hidden|accessibilityElementsHidden)=\{|\b(opacity|elevation|zIndex|transform): [^,}]*\?/;
const loose = (code: string) => viewTags(code).filter(tag => !tag.endsWith("/>") && COMES_AND_GOES.test(tag) && !tag.includes("collapsable={false}"));

it("View с приходящим признаком есть у Android всегда", () => {
  const found = [join(ROOT, "app"), join(ROOT, "src")].flatMap(sources)
    .flatMap(file => loose(readFileSync(file, "utf8")).map(tag => `${relative(ROOT, file).replace(/\\/g, "/")}: ${tag.replace(/\s+/g, " ").slice(0, 120)}`));
  expect(found).toEqual([]);
});

it("правило видит то, что ловит, и не цепляется к остальному", () => {
  expect(loose(`<View style={{ flex: 1 }} importantForAccessibility={open ? "no-hide-descendants" : "auto"}>{children}</View>`)).toHaveLength(1);
  expect(loose(`<View\n  onLayout={e => set(e)} pointerEvents={busy ? "none" : "auto"}\n>`)).toHaveLength(1);
  expect(loose(`<View style={{ gap: 8, opacity: old ? 0.45 : 1 }}><Text/></View>`)).toHaveLength(1);
  // Всегда одно и то же, без детей или уже постоянный.
  expect(loose(`<View pointerEvents="none" style={{ opacity: 0.5 }}><Text/></View>`)).toEqual([]);
  expect(loose(`<View style={{ width: 8, opacity: on ? 1 : 0.3 }} />`)).toEqual([]);
  expect(loose(`<View collapsable={false} pointerEvents={busy ? "none" : "auto"}><Text/></View>`)).toEqual([]);
});
