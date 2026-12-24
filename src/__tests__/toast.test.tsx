/**
 * Сообщение сверху: новое не пропадает вслед за прежним.
 *
 * Уход прежнего заканчивался уже после прихода нового и стирал то, что на
 * экране: «Заказ отправлен» не показывалось. Теперь каждое убирает только себя.
 *
 * Нарочная поломка: в gone() звать hide() без проверки — падает первый.
 */
/** Двойник заканчивает движение сразу, а беда была как раз в том, что происходит до его конца. */
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("react-native-reanimated"),
  __esModule: true,
  withTiming: (to: number, { duration }: { duration: number }, done?: () => void) => { if (done) setTimeout(done, duration); return to; },
}));

import React from "react";
import { act, render, screen } from "@testing-library/react";
import { ToastHost } from "../components/Toast";
import { onRetap, retap } from "../lib/retap";
import { notify, useToastStore } from "../store/toast";

const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
beforeEach(() => { jest.useFakeTimers(); useToastStore.setState({ toast: null }); });
afterEach(() => { jest.useRealTimers(); });

it("пришло, пока прежнее уходило, — и стоит своё время", () => {
  render(<ToastHost />);
  act(() => { notify.success("Заказ отправлен"); });
  wait(2700);
  expect(screen.getByText("Заказ отправлен")).toBeTruthy();
  act(() => { notify.error("Нет связи: заказ в очереди"); });
  wait(1000);
  expect(screen.queryByText("Заказ отправлен")).toBeNull();
  expect(screen.getByText("Нет связи: заказ в очереди")).toBeTruthy();
});

it("ошибку видно дольше, чем «Готово», но и она уходит сама", () => {
  render(<ToastHost />);
  act(() => { notify.success("Сохранено"); });
  wait(3500);
  expect(screen.queryByText("Сохранено")).toBeNull();
  act(() => { notify.error("Не сохранено"); });
  wait(3500);
  expect(screen.getByText("Не сохранено")).toBeTruthy();
  wait(3000);
  expect(screen.queryByText("Не сохранено")).toBeNull();
});

it("одинаковые подряд — второе живёт заново, а не доживает за первым", () => {
  render(<ToastHost />);
  act(() => { notify.success("Добавлено"); });
  wait(2000);
  act(() => { notify.success("Добавлено"); });
  wait(1500);
  expect(screen.getByText("Добавлено")).toBeTruthy();
});

it("повторное нажатие на вкладку слышит только открытый экран", () => {
  const [open, left] = [jest.fn(), jest.fn()];
  const stop = onRetap(left);
  onRetap(open);
  stop();
  retap();
  expect(open).toHaveBeenCalledTimes(1);
  expect(left).not.toHaveBeenCalled();
});
