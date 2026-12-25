/**
 * Шторка выезжает и кнопка видна, даже если телефон не сказал о размере.
 *
 * ── Что было ──────────────────────────────────────────────────────────
 *
 * Где стоит шторка и какой ширины «Новый заказ», приложение узнавало только из
 * onLayout. Android, пока на экране что-то едет, собирает экран со второй
 * попытки и это сообщение теряет: шторка оставалась за нижним краем, а её
 * прозрачная завеса съедала следующее нажатие; главная кнопка стояла невидимой.
 *
 * Раскладки в jsdom нет, поэтому размер сообщает двойник, а onLayout молчит — как
 * в том самом случае.
 *
 * Нарочные поломки: убрать вопрос из useBox — падают все, кроме последнего;
 * поставить где-нибудь голый onLayout — падает последний.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import { Text } from "react-native";

const UI = jest.requireActual<{ measure: (node: HTMLElement, then: (...box: number[]) => void) => void }>("react-native-web/dist/cjs/exports/UIManager");
const measure = jest.spyOn(UI, "measure");
/** Все места на экране одного размера: проверяется, что его спросили, а не раскладка. */
const answer = (x: number, y: number, width: number, height: number) => measure.mockImplementation((_node, then) => then(x, y, width, height, 0, 0));

import { ActionFab } from "../components/kit/ActionFab";
import { BoxView } from "../components/kit/BoxView";
import { Segmented } from "../components/kit/Segmented";
import { Sheet } from "../components/kit/Sheet";

const still = { get: () => 0, set: () => {} } as never;
Object.defineProperty(document.documentElement, "clientHeight", { value: 800, configurable: true });
Object.defineProperty(document.documentElement, "clientWidth", { value: 360, configurable: true });

beforeEach(() => { jest.useFakeTimers(); window.dispatchEvent(new Event("resize")); answer(12, 8, 180, 420); });
afterEach(() => { jest.useRealTimers(); measure.mockReset(); });

it("место спрашивается сразу после сборки, один раз; нули — не ответ", () => {
  const onBox = jest.fn();
  answer(0, 0, 0, 0);
  const r = render(<BoxView onBox={onBox} />);
  expect(onBox).not.toHaveBeenCalled();
  answer(12, 8, 180, 40);
  r.rerender(<BoxView onBox={onBox} />);
  r.rerender(<BoxView onBox={onBox} />);
  expect(onBox.mock.calls).toEqual([[{ x: 12, y: 8, width: 180, height: 40 }]]);
});

it("шторка выезжает сама, хотя о размере никто не сказал", () => {
  const ui = () => <Sheet visible onClose={jest.fn()} testID="sheet"><Text>Вопрос</Text></Sheet>;
  const r = render(ui());
  const low = () => screen.getByTestId("sheet").style.transform;
  expect(low()).toBe("translateY(800px)");
  act(() => { jest.advanceTimersByTime(100); });
  // Двойник анимации считает место при отрисовке — перерисовываем.
  r.rerender(ui());
  expect(low()).toBe("translateY(0px)");
});

it("«Новый заказ» виден с первой отрисовки", () => {
  render(<ActionFab y={still} label="Новый заказ" onPress={jest.fn()} testID="fab" />);
  const button = screen.getByTestId("fab");
  expect(button.style.width).toBe("180px");
  expect(button.parentElement!.style.opacity).toBe("1");
});

it("подушка переключателя стоит под выбранным сразу", () => {
  const { container } = render(<Segmented items={[{ key: "a", label: "Наличные" }, { key: "b", label: "Карта" }]} value="b" onChange={jest.fn()} />);
  expect([...container.querySelectorAll<HTMLElement>("div")].some(d => d.style.width === "180px" && d.style.transform === "translateX(12px)")).toBe(true);
});

/**
 * Кто слушает onLayout сам и почему ему можно: без сообщения остаётся
 * начальное значение, и с ним экран цел.
 */
const FREE: Record<string, string> = {
  "app/(auth)/login.tsx": "высота нужна, только когда открылась клавиатура: не узнали — форма прокручивается",
  "src/components/kit/FitText.tsx": "меряет сам, сразу после показа; onLayout — только повод перемерить",
  "src/components/shop/ShopHead.tsx": "после какой прокрутки назвать магазин в шапке: по умолчанию 240",
};

it("размер узнают через useBox: голый onLayout может и не сработать", () => {
  const root = join(__dirname, "../..");
  const files = (at: string): string[] => readdirSync(join(root, at)).flatMap(f => {
    const path = `${at}/${f}`;
    if (statSync(join(root, path)).isDirectory()) return /^__/.test(f) ? [] : files(path);
    return /\.tsx?$/.test(f) ? [path] : [];
  });
  // Берут onLayout там, где его дал useBox, и там, где объяснено выше.
  const bare = [...files("app"), ...files("src")].filter(f => {
    const code = readFileSync(join(root, f), "utf8");
    return /onLayout=\{/.test(code) && !/useBox\(/.test(code);
  });
  expect(bare.sort()).toEqual(Object.keys(FREE).sort());
});
