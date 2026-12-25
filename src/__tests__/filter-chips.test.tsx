/**
 * Выбранный отбор всегда на виду.
 *
 * ── Что было ──────────────────────────────────────────────────────────
 *
 * Директор нажимал на главной «Доставлено», открывались «Заказы» — а в ряду
 * отбора видны «Все», «Новые», «Собираются»: выбранный стоял за правым краем, и
 * непонятно было, что показано. То же с «Отменёнными» у агента и с категорией у
 * края экрана.
 *
 * Нарочные поломки: убрать scrollTo — падают все; считать от левого края чипа, а
 * не от середины, — падает «посередине».
 */
const mockScroll = jest.fn();
/** Ширина ряда и место каждого чипа: раскладки в jsdom нет, её сообщает двойник. */
const mockRow = { wide: 360, chip: 120 };
jest.mock("react-native", () => {
  const RN = jest.requireActual("react-native");
  const { createElement, forwardRef, useEffect, useImperativeHandle } = require("react");
  const told = (on: undefined | ((e: object) => void), x: number, width: number) => on?.({ nativeEvent: { layout: { x, y: 0, width, height: 36 } } });
  const ScrollView = forwardRef(function Row({ onLayout, children, testID }: { onLayout?: (e: object) => void; children: unknown[]; testID?: string }, ref: unknown) {
    useImperativeHandle(ref, () => ({ scrollTo: mockScroll }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- телефон сообщает место один раз
    useEffect(() => { (children as { props: { onLayout?: (e: object) => void } }[]).forEach((c, i) => told(c.props.onLayout, i * mockRow.chip, mockRow.chip)); told(onLayout, 0, mockRow.wide); }, []);
    return createElement(RN.View, { testID }, children);
  });
  return new Proxy(RN, { get: (all, key) => (key === "ScrollView" ? ScrollView : all[key]) });
});

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { FilterChips } from "../components/kit/Segmented";

const ITEMS = ["все", "новые", "собираются", "едут", "доставлены", "отменены"].map(key => ({ key, label: key }));
const show = (value: string, onChange = jest.fn()) => {
  const ui = (v: string) => <FilterChips testID="by" items={ITEMS} value={v} onChange={onChange} home="все" />;
  const r = render(ui(value));
  return { onChange, choose: (v: string) => r.rerender(ui(v)) };
};

beforeEach(() => { mockScroll.mockClear(); });

it("открыли с готовым отбором — он сразу посередине, без езды", () => {
  show("доставлены");
  // Чип от 480 до 600: его середина 540, половина ряда 180.
  expect(mockScroll.mock.calls).toEqual([[{ x: 360, animated: false }]]);
});

it("выбрали другой — ряд доезжает до него; к первому возвращается в начало", () => {
  const { choose } = show("все");
  expect(mockScroll.mock.calls).toEqual([[{ x: 0, animated: false }]]);
  choose("едут");
  expect(mockScroll).toHaveBeenLastCalledWith({ x: 240, animated: true });
  choose("все");
  expect(mockScroll).toHaveBeenLastCalledWith({ x: 0, animated: true });
});

it("нажатие выбирает, а по выбранному — снимает отбор", () => {
  const { onChange, choose } = show("все");
  fireEvent.click(screen.getByTestId("by-едут"));
  expect(onChange).toHaveBeenLastCalledWith("едут");
  choose("едут");
  fireEvent.click(screen.getByTestId("by-едут"));
  expect(onChange).toHaveBeenLastCalledWith("все");
});
