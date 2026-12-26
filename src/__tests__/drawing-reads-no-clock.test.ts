import { readdirSync, readFileSync, statSync } from "fs";
import { join, posix, relative } from "path";
import * as ts from "typescript";

/**
 * При отрисовке экран не смотрит на часы сам.
 *
 * Собранный код (React Compiler) запоминает new Date() и Date.now() вместе с тем,
 * что из них сложено, и пересчитывает, только когда сменится что-то ещё. Глазами
 * этого не видно: в разработке приложение то и дело перезапускают, а у людей оно
 * живёт сутками — и «сегодня» остаётся вчерашним.
 *
 * Нужное время берётся подпиской — useToday, useHour, useMinute, useNow — и
 * отдаётся дальше параметром. Обработчикам нажатий, useEffect и начальному
 * значению useState часы разрешены: там миг и нужен.
 */
const ROOT = join(__dirname, "../..");
type Sources = Map<string, string>;
type Fn = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;

const isFn = (n: ts.Node): n is Fn => ts.isFunctionDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n);
const DRAWS = /^(use[A-Z]|[A-Z])/;
/** Свои «сегодня» и у date-fns. */
const LIBRARY = /^(isToday|isYesterday|isTomorrow|isPast|isFuture|isThis(Hour|Week|Month|Year)|(start|end)Of(Today|Tomorrow|Yesterday)|formatDistanceToNow(Strict)?)$/;
/** Функция внутри этих вызовов выполняется тут же, вместе с отрисовкой. */
const AT_ONCE = /(^|\.)(useMemo|map|flatMap|filter|find|findIndex|some|every|reduce|sort|forEach|from)$/;
/** А здесь нужен именно первый миг. */
const ONCE = /^(React\.)?(useState|useRef|useReducer)$/;

const isClock = (n: ts.Node): boolean =>
  (ts.isNewExpression(n) && n.expression.getText() === "Date" && !n.arguments?.length)
  || (ts.isCallExpression(n) && /^(Date|performance)\.now$/.test(n.expression.getText()));

function ownerOf(n: ts.Node): { fn?: Fn; param?: ts.ParameterDeclaration; once: boolean } {
  let param: ts.ParameterDeclaration | undefined, once = false;
  for (let p = n.parent; p; p = p.parent) {
    if (isFn(p)) return { fn: p, param, once };
    if (ts.isParameter(p)) param = p;
    if (ts.isCallExpression(p) && ONCE.test(p.expression.getText())) once = true;
  }
  return { param, once };
}
const nameOf = (fn: Fn): string | undefined => fn.name?.getText() ?? (ts.isVariableDeclaration(fn.parent) ? fn.parent.name.getText() : undefined);

/** Кто смотрит на часы при отрисовке: «файл:строка что». */
export function clockReads(sources: Sources): string[] {
  const files = new Map([...sources].map(([file, text]) => [file, ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS)]));
  const each = (run: (n: ts.Node, file: string) => void) => files.forEach((src, file) => { const visit = (n: ts.Node) => { run(n, file); n.forEachChild(visit); }; visit(src); });

  /** Функции, что смотрят на часы: каким по счёту параметром время можно передать снаружи; -1 — никаким. */
  const readers = new Map<string, number>();
  // Что откуда подключено: своё («./», «../») и «сегодня» из date-fns.
  const imported = new Map<string, string>();
  each((n, file) => {
    if (!ts.isImportDeclaration(n) || !n.importClause?.namedBindings || !ts.isNamedImports(n.importClause.namedBindings)) return;
    const from = (n.moduleSpecifier as ts.StringLiteral).text, names = n.importClause.namedBindings.elements;
    if (/^date-fns(\/|$)/.test(from)) names.filter(e => LIBRARY.test((e.propertyName ?? e.name).text)).forEach(e => { imported.set(`${file}#${e.name.text}`, "date-fns"); readers.set("date-fns", -1); });
    if (!from.startsWith(".")) return;
    const path = posix.join(posix.dirname(file), from);
    const target = [`${path}.ts`, `${path}.tsx`, `${path}/index.ts`, `${path}/index.tsx`].find(f => files.has(f));
    if (target) for (const e of names) imported.set(`${file}#${e.name.text}`, `${target}#${(e.propertyName ?? e.name).text}`);
  });

  /** Читает ли этот узел часы — сам или через такую функцию. */
  const reads = (n: ts.Node, file: string): boolean => {
    if (isClock(n)) return true;
    if (!ts.isCallExpression(n) || !ts.isIdentifier(n.expression)) return false;
    const name = n.expression.text;
    const at = readers.get(imported.get(`${file}#${name}`) ?? `${file}#${name}`);
    return at !== undefined && (at === -1 || n.arguments.length <= at);
  };
  /** Функция, которая выполнит этот узел: из вычислений «на месте» — наружу. */
  const runner = (n: ts.Node): ReturnType<typeof ownerOf> => {
    const own = ownerOf(n);
    const call = own.fn?.parent;
    if (!own.fn || !call || nameOf(own.fn) || !ts.isCallExpression(call) || !AT_ONCE.test(call.expression.getText())) return own;
    const outer = runner(own.fn);
    return { fn: outer.fn, param: own.param ? undefined : outer.param, once: own.once || outer.once };
  };
  for (let known = -1; known !== readers.size;) {
    known = readers.size;
    each((n, file) => {
      if (!reads(n, file)) return;
      const { fn, param } = runner(n);
      const name = fn && nameOf(fn);
      // Экран и крючок отвечают за себя сами: ниже они и названы.
      if (!fn || !name || DRAWS.test(name) || !(ts.isSourceFile(fn.parent) || ts.isVariableDeclaration(fn.parent))) return;
      const at = param ? fn.parameters.indexOf(param) : -1;
      const key = `${file}#${name}`;
      if (!readers.has(key)) readers.set(key, at);
    });
  }

  const found: string[] = [];
  each((n, file) => {
    if (!reads(n, file)) return;
    const { fn, once } = runner(n);
    const name = fn && nameOf(fn);
    if (once || !name || !DRAWS.test(name)) return;
    const line = files.get(file)!.getLineAndCharacterOfPosition(n.getStart()).line + 1;
    found.push(`${file}:${line} ${name}: ${n.getText().replace(/\s+/g, " ").slice(0, 60)}`);
  });
  return found;
}

const walk = (dir: string): string[] => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  if (/^(__tests__|__mocks__|node_modules)$/.test(f)) return [];
  return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
});

it("ни один экран не берёт время при отрисовке", () => {
  const sources = new Map([...walk(join(ROOT, "app")), ...walk(join(ROOT, "src"))].map(p => [relative(ROOT, p).split("\\").join("/"), readFileSync(p, "utf8")]));
  expect(sources.size).toBeGreaterThan(300);
  expect(clockReads(sources)).toEqual([]);
});

describe("сама проверка", () => {
  const LIB = "export const key = (d: Date) => String(d);\nexport function today(now = new Date()) { return key(now); }\nexport function when(iso: string) { return iso === key(new Date()); }\nexport const live = (p: object, day = today()) => day;";
  const seen = (body: string, head = "") => clockReads(new Map([["src/lib/d.ts", LIB], ["src/A.tsx", `import { today, when, live as fresh } from "./lib/d";\n${head}export function A({ p, at }: { p: object; at: string }) {\n${body}\n}`]])).length;

  it.each([
    ["прямо", "return <T d={new Date()} />;"],
    ["внутри useMemo", "const d = useMemo(() => Date.now(), []);"],
    ["внутри перебора", "return [1, 2].map(n => new Date().getHours() + n);"],
    ["через функцию, которая смотрит сама", "return when(at);"],
    ["через запасное значение", "return today();"],
    ["через вторую руку и под другим именем", "return fresh(p);"],
    ["библиотечное «сегодня»", "return isToday(new Date(at));", 'import { isToday } from "date-fns/isToday";\n'],
  ])("видит: %s", (_, body, head = "") => expect(seen(body, head)).toBe(1));

  it.each([
    ["время передано", "const now = useNow(1000); return today(new Date(now));"],
    ["передано и под другим именем", "return fresh(p, at);"],
    ["начальное значение", "const [d] = useState(() => new Date()); const r = useRef(Date.now());"],
    ["нажатие", "return <T onPress={() => { send(Date.now()); }} />;"],
    ["useEffect", "useEffect(() => { log(new Date()); }, []);"],
    ["обычная дата", "return new Date(at).getTime();"],
    ["чужое isToday, данное снаружи", "return isToday(at);"],
  ])("не трогает: %s", (_, body) => expect(seen(body)).toBe(0));

  it("крючок тоже рисует", () => expect(seen("return useLate();", "function useLate() { return Date.now(); }\n")).toBe(1));
});
