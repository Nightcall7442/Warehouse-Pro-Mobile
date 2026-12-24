/**
 * Тихая заливка видна на том, на чём лежит.
 *
 * В светлой теме карточка белая, а окно и нижняя полоса серые — и тихая кнопка
 * была того же серого: «Не сейчас», «−» и «+» у товара, «Отклонить» читались
 * надписями без кнопки. На белой карточке та же кнопка, наоборот, должна
 * остаться серой.
 */
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { BottomBar } from "../components/kit/BottomBar";
import { ChipWrap } from "../components/kit/ChipWrap";
import { Group } from "../components/kit/Group";
import { MiniButton } from "../components/kit/MiniButton";
import { Sheet } from "../components/kit/Sheet";
import { useThemeStore } from "../store/theme";
import { paletteFor } from "../theme";

const fill = (el: Element) => getComputedStyle(el).backgroundColor;
const clear = (color: string) => !color || color === "transparent" || color === "rgba(0, 0, 0, 0)";

/** Цвет того, что под элементом: ближайший закрашенный предок. */
function behind(el: Element): string {
  for (let up = el.parentElement; up; up = up.parentElement) if (!clear(fill(up))) return fill(up);
  throw new Error("под кнопкой ничего не закрашено — сравнивать не с чем");
}

const quiet = (id: string) => <MiniButton testID={id} tone="quiet" label="Не сейчас" onPress={() => {}} />;
const seen = (id: string) => {
  const el = screen.getByTestId(id);
  expect(clear(fill(el))).toBe(false);
  expect(fill(el)).not.toBe(behind(el));
};

describe.each([["светлая", false], ["тёмная", true]])("%s тема", (_name, isDark) => {
  beforeEach(() => useThemeStore.setState({ isDark, colors: paletteFor(isDark) }));
  afterEach(cleanup);

  it("на окне: в содержимом, под ним и на карточке внутри окна", () => {
    render(<Sheet visible onClose={() => {}} footer={quiet("foot")}>{quiet("body")}<Group>{quiet("card")}</Group></Sheet>);
    seen("body"); seen("foot"); seen("card");
  });

  it("на нижней полосе: сама кнопка и то, что над ней", () => {
    render(<BottomBar above={quiet("above")}>{quiet("bar")}</BottomBar>);
    seen("bar"); seen("above");
  });

  it("на карточке — как была", () => {
    render(<Group>{quiet("plain")}</Group>);
    seen("plain");
  });

  it("чипы ответа на окне", () => {
    render(<Sheet visible onClose={() => {}}><ChipWrap testID="why" label="Почему" value={null} onChange={() => {}} items={[{ key: "a", label: "Передумал" }]} /></Sheet>);
    seen("why-a");
  });
});
