/**
 * Выбор обещанного срока: прошедшего времени он не предлагает.
 *
 * «Сегодня» в три часа дня ставило 09:00 этого же дня — заказ сразу становился
 * просроченным. Нарочная поломка: вернуть d.left[0] на TIME_CHOICES[0].
 */
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { PromisedDelivery } from "../components/order/PromisedDelivery";
import { useLangStore } from "../i18n";

/** Местное время телефона — обещают по нему. */
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m);
const show = (now: Date, value: string | null = null, over: object = {}) => {
  jest.useFakeTimers({ now, doNotFake: ["performance", "queueMicrotask"] });
  const onChange = jest.fn();
  render(<PromisedDelivery value={value} onChange={onChange} {...over} />);
  return onChange;
};
const day = (label: string) => screen.getByLabelText(`День доставки: ${label}`);
const time = (tm: string) => screen.getByLabelText(`Время доставки: ${tm}`);

beforeEach(() => useLangStore.setState({ lang: "ru" }));
afterEach(() => jest.useRealTimers());

it("«Сегодня» после обеда — ближайший час, который ещё впереди", () => {
  const onChange = show(at(24, 15, 10));
  fireEvent.click(day("Сегодня"));
  expect(onChange).toHaveBeenCalledWith(at(24, 17).toISOString());
});

it("«Завтра» — с утра", () => {
  const onChange = show(at(24, 15, 10));
  fireEvent.click(day("Завтра"));
  expect(onChange).toHaveBeenCalledWith(at(25, 9).toISOString());
});

it("час без дня: прошедший — завтра, будущий — сегодня", () => {
  const onChange = show(at(24, 15, 10));
  fireEvent.click(time("09:00"));
  expect(onChange).toHaveBeenLastCalledWith(at(25, 9).toISOString());
  fireEvent.click(time("17:00"));
  expect(onChange).toHaveBeenLastCalledWith(at(24, 17).toISOString());
});

it("выбрано «сегодня» — прошедшие часы не нажать", () => {
  const onChange = show(at(24, 15, 10), at(24, 17).toISOString());
  fireEvent.click(time("09:00"));
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(time("19:00"));
  expect(onChange).toHaveBeenCalledWith(at(24, 19).toISOString());
});

it("другой день держит выбранный час", () => {
  const onChange = show(at(24, 15, 10), at(24, 17).toISOString());
  fireEvent.click(day("Завтра"));
  expect(onChange).toHaveBeenCalledWith(at(25, 17).toISOString());
});

it("поздно вечером «Сегодня» уже не предлагается", () => {
  show(at(24, 19, 30));
  expect(screen.queryByLabelText("День доставки: Сегодня")).toBeNull();
  expect(day("Завтра")).toBeTruthy();
});

it("срок прошёл — новый час относится к ближайшему дню, а не к прошедшему", () => {
  const onChange = show(at(24, 10), at(22, 13).toISOString());
  expect(screen.getByText("Просрочен")).toBeTruthy();
  fireEvent.click(time("13:00"));
  expect(onChange).toHaveBeenCalledWith(at(24, 13).toISOString());
});

it("только показ: ни кнопок, ни «необязательно»", () => {
  show(at(24, 10), null, { editable: false });
  expect(screen.queryByLabelText(/^День доставки/)).toBeNull();
  expect(screen.queryByText("необязательно")).toBeNull();
});
