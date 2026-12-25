/**
 * Клавиатура не остаётся на экране, когда поля уже нет.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * На настоящем Android (10, 14 и 16, у всех ролей): нашли магазин по названию —
 * и клавиатура стоит поверх «Товаров» и «Подтвердить заказ»; сохранили карточку
 * магазина или закрыли окно с числом — и она висит вовсе без поля, на
 * пол-экрана, пока не нажмут «назад» телефона. Поле, убранное вместе со своим
 * шагом, её за собой не закрывает: прятать надо заранее.
 *
 * ── Что проверяется ─────────────────────────────────────────────────────────
 *
 * Ни одно поле с курсором не уходит с экрана: сначала курсор, мигом позже поле.
 *
 * Нарочные поломки (каждая роняет проверки ниже): afterKeyboard зовёт сразу;
 * два касания — два действия; из стрелки, главной кнопки, плиток, шага, шторки,
 * причин, «Нет», закрытия поиска, выбора сотрудника или корня убран вызов;
 * useKeyboardLift начинает с нуля.
 */
jest.mock("../api", () => ({ API_BASE: "https://test.local" }));

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Keyboard, Text } from "react-native";
import ts from "typescript";
import { keyboardAway, tapField, typingIn, watchKeyboard } from "../__mocks__/typing-double";
import { FailReasonSheet } from "../components/courier/FailReasonSheet";
import { GivenMoney } from "../components/courier/GivenMoney";
import { InputField } from "../components/kit/InputField";
import { MiniButton } from "../components/kit/MiniButton";
import { Sheet } from "../components/kit/Sheet";
import { SheetHost } from "../components/kit/SheetHost";
import { TopBar } from "../components/kit/TopBar";
import { LoginHead } from "../components/login/LoginHead";
import { ChecklistRow } from "../components/plans/ChecklistRow";
import { NoOrderReasonSheet } from "../components/plans/NoOrderReasonSheet";
import { useKeyboardLift } from "../hooks/useKeyboardLift";
import { useSteps } from "../hooks/useSteps";
import type { Given } from "../lib/handover";
import { afterKeyboard } from "../lib/keyboard";

jest.mock("../hooks/useHardwareBack", () => ({ useHardwareBack: jest.fn() }));
jest.mock("../hooks/useSwipeBack", () => ({ useSwipeBack: jest.fn() }));
jest.mock("../components/SecureImage", () => ({ SecureImage: () => null }));

const hung = watchKeyboard();
const noop = () => {};
const field = (id: string) => screen.getByTestId(id);
/** Нажать и увидеть: поле ещё на месте, курсора в нём уже нет, а мигом позже нет и поля. */
async function leaves(press: () => void, gone: string) {
  press();
  expect(typingIn()).toBeNull();
  expect(screen.queryByTestId(gone)).not.toBeNull();
  await keyboardAway();
  expect(screen.queryByTestId(gone)).toBeNull();
  expect(hung).toEqual([]);
}

describe("сначала клавиатура, потом действие", () => {
  it("ничего не набирают — сразу; набирают — мигом позже", async () => {
    const go = jest.fn();
    afterKeyboard(go);
    expect(go).toHaveBeenCalledTimes(1);

    render(<InputField testID="name" label="Имя" value="" onChange={noop} />);
    tapField(field("name"));
    afterKeyboard(go);
    expect(typingIn()).toBeNull();
    expect(go).toHaveBeenCalledTimes(1);
    await keyboardAway();
    expect(go).toHaveBeenCalledTimes(2);
  });

  it("второе касание в тот же миг не считается, следующее — считается", async () => {
    const go = jest.fn();
    render(<InputField testID="name" label="Имя" value="" onChange={noop} />);
    tapField(field("name"));
    afterKeyboard(go);
    afterKeyboard(go);
    await keyboardAway();
    expect(go).toHaveBeenCalledTimes(1);
    afterKeyboard(go);
    expect(go).toHaveBeenCalledTimes(2);
  });
});

/** Страница с полем, которое уходит от нажатия. */
function Page({ button }: { button: (leave: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return <>{button(() => setOpen(false))}{open ? <InputField testID="name" label="Имя" value="" onChange={noop} /> : null}</>;
}

describe("чем уходят с поля", () => {
  it.each([
    ["стрелка вверху", (leave: () => void) => <TopBar title="Правка" onBack={leave} />, "Назад"],
    ["стрелка на входе", (leave: () => void) => <LoginHead title="Код" note="" tight={false} onBack={leave} />, "Назад"],
    ["главная кнопка", (leave: () => void) => <MiniButton tone="solid" label="Сохранить" onPress={leave} />, "Сохранить"],
  ])("%s", async (_name, button, label) => {
    render(<Page button={button} />);
    tapField(field("name"));
    await leaves(() => fireEvent.click(screen.getByLabelText(label)), "name");
  });

  it("обычная кнопка набирать не мешает; «Войти» — тоже: после отказа правят пароль", () => {
    const go = jest.fn();
    render(<><InputField testID="name" label="Имя" value="" onChange={noop} /><MiniButton label="Ещё" onPress={go} /><MiniButton tone="solid" keepKeyboard label="Войти" onPress={go} /></>);
    tapField(field("name"));
    fireEvent.click(screen.getByLabelText("Ещё"));
    fireEvent.click(screen.getByLabelText("Войти"));
    expect(go).toHaveBeenCalledTimes(2);
    expect(typingIn()).toBe(field("name"));
  });

  it("следующий шаг: поиск остаётся под ним, но без курсора", async () => {
    function Steps() {
      const { steps, go } = useSteps<string>(() => "магазин", noop);
      return <><InputField testID="search" label="Поиск" value="" onChange={noop} /><MiniButton label="Дальше" onPress={() => go("товары")} /><Text testID="at">{steps.join(" → ")}</Text></>;
    }
    render(<Steps />);
    tapField(field("search"));
    fireEvent.click(screen.getByLabelText("Дальше"));
    expect(typingIn()).toBeNull();
    await keyboardAway();
    expect(field("at").textContent).toBe("магазин → товары");
  });
});

describe("поле, которое появляется по ответу", () => {
  it("«Другая сумма» → «Вся сумма»", async () => {
    function Money() {
      const [given, setGiven] = useState<Given | null>("other");
      return <GivenMoney tag="deliver" owed={900} given={given} sum="100" way="cash" sumProblem={null} onChange={next => { if (next.given) setGiven(next.given); }} />;
    }
    render(<Money />);
    tapField(field("deliver-sum"));
    await leaves(() => fireEvent.click(field("given-full")), "deliver-sum");
  });

  it("не доставлено: «Другое» → готовая причина", async () => {
    render(<FailReasonSheet order={{ id: 1, orderNumber: "15", shopName: "Лавка" } as never} onCancel={noop} onConfirm={noop} />);
    fireEvent.click(field("fail-other"));
    await keyboardAway();
    tapField(field("fail-text"));
    await leaves(() => fireEvent.click(field("fail-0")), "fail-text");
  });

  it("без заказа: «Другое» → готовая причина", async () => {
    render(<NoOrderReasonSheet visible onCancel={noop} onConfirm={noop} />);
    fireEvent.click(field("no-order-other"));
    await keyboardAway();
    tapField(field("no-order-note"));
    await leaves(() => fireEvent.click(field("no-order-closed")), "no-order-note");
  });

  it("чек-лист: «Нет» убирает цену и акцию, «Есть» у соседнего набирать не мешает", async () => {
    function List() {
      const [present, setPresent] = useState<Record<number, boolean | undefined>>({ 7: true });
      return <>{[7, 8].map(id => <ChecklistRow key={id} productId={id} productName={`Товар ${id}`} present={present[id]} price="" promoNote="" first last onMark={(p, v) => setPresent(was => ({ ...was, [p]: v }))} onPrice={noop} onPromo={noop} />)}</>;
    }
    render(<List />);
    const price = () => screen.queryAllByPlaceholderText("Цена");
    tapField(price()[0]);
    fireEvent.click(screen.getByLabelText("Есть: Товар 8"));
    expect(typingIn()).toBe(price()[0]);
    expect(price()).toHaveLength(2);
    fireEvent.click(screen.getByLabelText("Нет: Товар 7"));
    expect(typingIn()).toBeNull();
    await keyboardAway();
    expect(price()).toHaveLength(1);
    expect(hung).toEqual([]);
  });
});

describe("шторка", () => {
  const ui = (visible: boolean) => <><SheetHost /><InputField testID="search" label="Поиск" value="" onChange={noop} /><Sheet visible={visible} onClose={noop} testID="sheet"><InputField testID="amount" label="Сколько" value="" onChange={noop} autoFocus /></Sheet></>;

  it("открылась — поиск под ней отпущен, а её собственное поле с курсором; закрылась — и оно без курсора", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    const r = render(ui(false));
    tapField(field("search"));
    r.rerender(ui(false));
    // Закрытая шторка есть у половины строк списка: поиску над ними она не мешает.
    expect(dismiss).not.toHaveBeenCalled();
    r.rerender(ui(true));
    await keyboardAway();
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(typingIn()).toBe(field("amount"));
    // Набирают — экран перерисовывается, курсор на месте.
    r.rerender(ui(true));
    expect(typingIn()).toBe(field("amount"));
    r.rerender(ui(false));
    await keyboardAway();
    expect(screen.queryByTestId("sheet")).toBeNull();
    expect(hung).toEqual([]);
    dismiss.mockRestore();
  });

  it("в шторке сразу набирают — клавиатура от поиска переходит к её полю, не прячась; закрылась — спрятана", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    const typing = (visible: boolean) => <><SheetHost /><InputField testID="search" label="Поиск" value="" onChange={noop} /><Sheet visible={visible} typing onClose={noop} testID="sheet"><InputField testID="amount" label="Сколько" value="" onChange={noop} autoFocus /></Sheet></>;
    const r = render(typing(false));
    tapField(field("search"));
    r.rerender(typing(true));
    await keyboardAway();
    expect(typingIn()).toBe(field("amount"));
    expect(dismiss).not.toHaveBeenCalled();
    r.rerender(typing(false));
    await keyboardAway();
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("sheet")).toBeNull();
    expect(hung).toEqual([]);
    dismiss.mockRestore();
    // Курсор в такой шторке ставит она сама: без него клавиатура осталась бы от чужого поля.
    const typers = [...files("app"), ...files("src/components")].filter(file => /<Sheet\b[^>]*\styping\b/.test(read(file)));
    expect(typers).toEqual(["src/components/goods/AmountWindow.tsx"]);
    expect(read(typers[0])).toContain("autoFocus={!toDiscount}");
    expect(read(typers[0])).toContain("autoFocus={toDiscount}");
  });

  it("клавиатура уже стояла — шторка сразу над ней: события об этом не будет", () => {
    const Lift = () => { const { height, lift } = useKeyboardLift(); return <Text testID="lift">{`${height} ${lift.get()}`}</Text>; };
    const kb = Keyboard as unknown as { metrics?: () => { height: number } | undefined };
    kb.metrics = () => ({ height: 280 });
    const up = render(<Lift />);
    expect(field("lift").textContent).toBe("280 280");
    up.unmount();
    kb.metrics = () => undefined;
    render(<Lift />);
    expect(field("lift").textContent).toBe("0 0");
    delete kb.metrics;
  });
});

const ROOT = join(__dirname, "../..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
const files = (dir: string): string[] => readdirSync(join(ROOT, dir)).flatMap(name => {
  const at = `${dir}/${name}`;
  return statSync(join(ROOT, at)).isDirectory() ? (name.startsWith("__") ? [] : files(at)) : at.endsWith(".tsx") ? [at] : [];
});

it("страница поверх страницы: корень прячет клавиатуру ушедшей", () => {
  const src = read("app/_layout.tsx");
  expect(src).toContain("const LEFT = { blur: () => Keyboard.dismiss(), beforeRemove: () => Keyboard.dismiss() };");
  expect(src).toMatch(/<Stack\s+screenListeners=\{LEFT\}/);
});

/** Поля, которые то есть, то нет, а своего вызова в файле не нужно, — и почему. */
const STEADY: Record<string, string> = {
  "src/components/courier/GivenMoney.tsx": "убирают плитки — они отпускают сами (ChoiceTiles)",
  "src/components/courier/HandGoods.tsx": "убирают плитки — они отпускают сами (ChoiceTiles)",
  "src/components/goods/AmountWindow.tsx": "скидка — у тех, кому она положена, на всё время окна",
  "app/merchandiser/visit.tsx": "поиск — у длинного чек-листа",
  "src/components/order/edit/OrderEdit.tsx": "скидка и примечание — у офиса",
  "src/components/plans/PeopleList.tsx": "поиск — у длинного списка",
  "src/components/plans/NormWindow.tsx": "сумма и заказы — не у мерчандайзера",
};

it("поле, которое убирают с экрана нажатием, отпускает клавиатуру само", () => {
  const FIELDS = new Set(["InputField", "SearchField", "TextInput"]);
  const loose: string[] = [];
  for (const file of [...files("app"), ...files("src/components")]) {
    const text = read(file);
    const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let sometimes = false;
    const walk = (node: ts.Node, maybe: boolean) => {
      if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && FIELDS.has(node.tagName.getText(tree)) && maybe) sometimes = true;
      const inside = maybe || ts.isConditionalExpression(node) || (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken);
      // Своя функция — свой экран: условие снаружи её не касается.
      ts.forEachChild(node, child => walk(child, ts.isFunctionDeclaration(child) ? false : inside));
    };
    walk(tree, false);
    if (sometimes && !text.includes("afterKeyboard(") && !(file in STEADY)) loose.push(file);
  }
  expect(loose).toEqual([]);
});
