import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";
import * as ts from "typescript";

/**
 * Слова в разметке стоят только внутри <Text>.
 *
 * В «Профиле» после закрытой строки остался комментарий `// i18n-ignore`. Для
 * JSX это не комментарий, а слова: React Native пытался нарисовать их прямо в
 * карточке, а рисовать текст умеет только Text. В разработке — красное окно,
 * у людей — в лучшем случае пусто.
 *
 * Нарочная поломка: допиши в profile.tsx после любого `/>` пару слов.
 */
const ROOT = join(__dirname, "../..");

/** Свои кирпичи, которые кладут детей в <Text> сами. */
const WRITES_TEXT = new Set(["Text", "Animated.Text", "Button", "Badge", "SectionLabel", "SectionTitle", "Caption", "Label", "ActionBtn"]);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap(f => {
    const p = join(dir, f);
    if (f === "__tests__" || f === "node_modules") return [];
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

function bareText(file: string): string[] {
  const src = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node) && node.text.trim()) {
      const parent = node.parent;
      const tag = ts.isJsxElement(parent) ? parent.openingElement.tagName.getText(src) : "<>";
      if (!WRITES_TEXT.has(tag)) {
        const line = src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1;
        found.push(`${relative(ROOT, file).split("\\").join("/")}:${line} <${tag}> ${node.text.trim().slice(0, 40)}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(src);
  return found;
}

it("ни в одном экране нет слов вне <Text>", () => {
  expect([...walk(join(ROOT, "app")), ...walk(join(ROOT, "src", "components"))].flatMap(bareText)).toEqual([]);
});
