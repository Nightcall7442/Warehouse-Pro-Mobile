/**
 * Надпись в одну строку: места хватает — во весь размер, не хватает — мельче, но целиком.
 *
 * ── Что было ──────────────────────────────────────────────────────────
 *
 * Ужимать надпись поручалось React Native (adjustsFontSizeToFit). На Android он
 * ищет размер перебором и на каждом шаге отбрасывает дробь: «Войти» на экране
 * 1080 × 2400 выходило на 14 % мельче задуманного, хотя кнопка во всю ширину.
 * Нашлось на снимках с настоящего Android; в браузере подгонки нет, и там всё было ровно.
 *
 * Раскладки в jsdom нет: размеры сообщает двойник.
 *
 * Нарочные поломки: не смотреть на высоту — падает «второй раз не мельчает»;
 * уменьшать всегда — «места хватает»; убрать поля у подписи вкладки — «соседних
 * вкладок»; вернуть adjustsFontSizeToFit куда-нибудь — последний.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { render, screen } from "@testing-library/react";
import { Platform } from "react-native";

const UI = jest.requireActual<{ measure: (node: HTMLElement, then: (...box: number[]) => void) => void }>("react-native-web/dist/cjs/exports/UIManager");
let room = [200, 20], line = [80, 20];
jest.spyOn(UI, "measure").mockImplementation((node, then) => { const [w, h] = node.dataset.testid === "sum" ? line : room; then(0, 0, w, h, 0, 0); });

import { FitText } from "../components/kit/FitText";

const sum = () => screen.getByTestId("sum").style;
beforeEach(() => { room = [200, 20]; line = [80, 20]; });

it("места хватает — надпись во весь размер", () => {
  render(<FitText testID="sum">Войти</FitText>);
  expect(sum().transform).toBe("");
  // Настоящая ширина видна, только если место её не сжимает.
  expect(sum().maxWidth).toBe("1000%");
});

it("не хватает — ужимается ровно до места и к своему краю, цифры целы", () => {
  line = [250, 20];
  render(<FitText testID="sum" side="right">1 234 567 890 сум</FitText>);
  expect(sum().transform).toBe("scale(0.8)");
  expect(sum().transformOrigin).toBe("100% 50%");
  expect(screen.getByText("1 234 567 890 сум")).toBeTruthy();
});

it("уменьшенная отвечает уменьшенным размером — второй раз не мельчает, а стало короче — вырастает обратно", () => {
  line = [250, 20];
  const r = render(<FitText testID="sum">1 234 567 890 сум</FitText>);
  expect(sum().transform).toBe("scale(0.8)");
  line = [200, 16];
  r.rerender(<FitText testID="sum">1 234 567 891 сум</FitText>);
  expect(sum().transform).toBe("scale(0.8)");
  line = [64, 16];
  r.rerender(<FitText testID="sum">0 сум</FitText>);
  expect(sum().transform).toBe("");
});

it("имя мельче своего предела не становится: дальше многоточие", () => {
  render(<FitText testID="sum" least={0.8}>Магазин продуктов на Амира Темура</FitText>);
  expect(sum().maxWidth).toBe("125%");
});

it("экран скрыт, и мерить нечего — до показа ужимает система: сумму не обрежет", () => {
  const was = Platform.OS;
  Platform.OS = "android";
  try {
    room = [0, 0]; line = [0, 0];
    render(<FitText testID="sum">2 845 000 сум</FitText>);
    expect(sum().maxWidth).toBe("100%");
  } finally { Platform.OS = was; }
});

it("подписи соседних вкладок не сливаются в одно слово", () => {
  const bar = readFileSync(join(__dirname, "../../app/(tabs)/_layout.tsx"), "utf8");
  const box = /<FitText[\s\S]*?box=\{\{([^}]*)\}\}/.exec(bar)?.[1];
  // Место — вся вкладка, а не сама надпись: иначе ей кажется, что его хватает.
  expect(box).toContain('alignSelf: "stretch"');
  expect(box).toMatch(/marginHorizontal: [2-9]/);
});

it("своими силами React Native надписи не ужимает нигде", () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? (n === "__tests__" || n === "__mocks__" ? [] : files(p)) : /\.tsx$/.test(n) ? [p] : []; });
  const root = join(__dirname, "../..");
  const guilty = [...files(join(root, "app")), ...files(join(root, "src"))].filter(f => !f.endsWith("FitText.tsx") && readFileSync(f, "utf8").includes("adjustsFontSizeToFit"));
  expect(guilty).toEqual([]);
});

