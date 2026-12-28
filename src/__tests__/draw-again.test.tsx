/**
 * Потерянная перемена экрана становится на место сама (lib/draw-again).
 *
 * Рисует здесь тот самый рисовальщик, что едет в телефон, — боевой, из React Native; вместо
 * телефона двойник: помнит, что ему велели нарисовать, и умеет потерять перемену, как теряет
 * её Android, когда поперёк легла анимация. На эмуляторе так и стояло: место найдено, а на
 * экране «Ищем место» — полторы минуты, пока обход не сдался.
 *
 * Нарочные поломки: убрать <DrawAgain /> из корня или строку из metro.config.js; не звать
 * listen; забыть emptyChange — экран перерисовывался бы без конца; сверять, не дождавшись тишины.
 */
// Рисовальщик боевой — и React под ним боевой: из разработки они не сходятся.
function mockReact(file: string) {
  const { dirname, join } = require("path");
  return jest.requireActual(join(dirname(require.resolve("react/package.json")), "cjs", file));
}
jest.mock("react", () => mockReact("react.production.js"));
jest.mock("react/jsx-runtime", () => mockReact("react-jsx-runtime.production.js"));
jest.mock("react-native", () => ({ ...jest.requireActual("react-native"), View: "RCTView" }));
jest.mock("react-native/Libraries/ReactPrivate/ReactNativePrivateInitializeCore", () => ({}));
jest.mock("react-native/Libraries/ReactPrivate/ReactNativePrivateInterface", () => {
  const bare = ({ children: _, ...props }: Record<string, unknown>) => props;
  return {
    ReactNativeViewConfigRegistry: { get: (name: string) => ({ uiViewClassName: name, validAttributes: {} }), customBubblingEventTypes: {}, customDirectEventTypes: {} },
    createAttributePayload: bare,
    diffAttributePayloads: (was: Record<string, unknown>, now: Record<string, unknown>) => (JSON.stringify(bare(was)) === JSON.stringify(bare(now)) ? null : bare(now)),
    createPublicInstance: () => ({}), createPublicRootInstance: () => ({}), createPublicTextInstance: () => ({}),
    RawEventEmitter: { emit: () => {} }, ReactFiberErrorDialog: { showErrorDialog: () => true }, UIManager: {},
  };
});

import { execFileSync } from "child_process";
import { readFileSync } from "fs";
import { join, relative } from "path";
import { createElement, useEffect, useState } from "react";
import { DrawAgain } from "../components/DrawAgain";
import { CALM_MS, listen } from "../lib/draw-again";

interface Drawn { props: Record<string, unknown>; kids: Drawn[] }
const phone = { asked: 0, loses: false, screen: [] as Drawn[] };
const words = (nodes = phone.screen): string => nodes.flatMap(n => [n.props.text, words(n.kids)]).filter(Boolean).join(" ");

const node = (n: Drawn, props = {}, kids = n.kids): Drawn => ({ props: { ...n.props, ...props }, kids: [...kids] });
const manager = {
  createNode: (_tag: number, _name: string, _root: number, props: object): Drawn => ({ props: { ...props }, kids: [] }),
  cloneNodeWithNewChildren: (n: Drawn) => node(n, {}, []),
  cloneNodeWithNewProps: node,
  cloneNodeWithNewChildrenAndProps: (n: Drawn, props: object) => node(n, props, []),
  createChildSet: (): Drawn[] => [],
  appendChild: (n: Drawn, kid: Drawn) => { n.kids.push(kid); },
  appendChildToSet: (set: Drawn[], kid: Drawn) => { set.push(kid); },
  completeRoot: (_root: number, set: Drawn[]) => { phone.asked++; if (phone.loses) phone.loses = false; else phone.screen = set; },
  registerEventHandler: () => {},
  unstable_getCurrentEventPriority: () => 1,
};

type Renderer = { render: (what: React.ReactElement, root: number, done: undefined, concurrent: boolean) => void; stopSurface: (root: number) => void };
let fabric: Renderer;
let say: (text: string) => void;
function Place() {
  const [text, setText] = useState("Ищем место");
  useEffect(() => { say = setText; }, []);
  return createElement("Label", { text });
}

const wait = (ms: number) => new Promise(done => setTimeout(done, ms));
/** Дольше тишины и с запасом на саму перемену. */
const calm = () => wait(CALM_MS + 150);
let root = 1;
const open = (...what: React.ReactElement[]) => fabric.render(createElement("Page", null, ...what), ++root, undefined, true);

beforeAll(() => {
  const all = globalThis as { __REACT_DEVTOOLS_GLOBAL_HOOK__?: unknown; nativeFabricUIManager?: unknown };
  // Пустышка из jest-expo: в телефоне её нет.
  delete all.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  all.nativeFabricUIManager = manager;
  listen();
  fabric = require("react-native/Libraries/Renderer/implementations/ReactFabric-prod");
});
beforeEach(() => { phone.asked = 0; phone.loses = false; phone.screen = []; });
afterEach(async () => { fabric.stopSurface(root); await calm(); });

it("потерянная перемена через миг на экране", async () => {
  open(<Place key="place" />, <DrawAgain key="again" />);
  await calm();
  phone.loses = true;
  say("Место найдено");
  await wait(60);
  // Телефон её потерял: программа знает, что место есть, а на экране прежнее.
  expect(words()).toBe("Ищем место");
  await calm();
  expect(words()).toBe("Место найдено");
});

it("за переменой идёт одна пустая, и на этом всё", async () => {
  open(<Place key="place" />, <DrawAgain key="again" />);
  await wait(60);
  expect(phone.asked).toBe(1);
  await calm();
  expect(phone.asked).toBe(2);
  await calm();
  await calm();
  expect(phone.asked).toBe(2);
  say("Место найдено");
  await calm();
  expect(phone.asked).toBe(4);
  await calm();
  expect(phone.asked).toBe(4);
});

it("перемены идут подряд — пустая ждёт тишины", async () => {
  open(<Place key="place" />, <DrawAgain key="again" />);
  await calm();
  const before = phone.asked;
  for (let i = 1; i <= 5; i++) { say(`Набрано ${i}`); await wait(CALM_MS / 3); }
  expect(phone.asked).toBe(before + 5);
  await calm();
  expect(phone.asked).toBe(before + 6);
  expect(words()).toBe("Набрано 5");
});

it("защита стоит в корне приложения и раньше самой React Native", () => {
  const app = join(__dirname, "..", "..");
  expect(readFileSync(join(app, "app/_layout.tsx"), "utf8")).toContain("<DrawAgain />");
  // Рисовальщик загружается вместе с React Native: встать после неё — всё равно что не вставать.
  const order = JSON.parse(execFileSync(process.execPath, ["-e", "console.log(JSON.stringify(require('./metro.config.js').serializer.getModulesRunBeforeMainModule('index.js')))"], { cwd: app, encoding: "utf8" })) as string[];
  const paths = order.map(path => relative(app, path).replace(/\\/g, "/"));
  expect(paths[0]).toBe("src/lib/draw-again.ts");
  expect(paths.join()).toContain("Libraries/Core/InitializeCore");
});
