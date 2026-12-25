/**
 * Заставка уходит после того, как первый экран собран, и ровно один раз.
 *
 * Нарочная поломка: снимать её сразу, без кадров, — падает первый; не ждать
 * готовности — второй.
 */
const mockHide = jest.fn(async () => {});
jest.mock("expo-splash-screen", () => ({ hideAsync: () => mockHide() }));

import { renderHook } from "@testing-library/react";
import { useSplash } from "../hooks/useSplash";

const FRAME = 16;
beforeEach(() => { jest.useFakeTimers(); mockHide.mockClear(); });
afterEach(() => { jest.useRealTimers(); });

it("готово — ещё кадр экран собирается под заставкой, потом она уходит", () => {
  renderHook(() => useSplash(true));
  expect(mockHide).not.toHaveBeenCalled();
  jest.advanceTimersByTime(FRAME);
  expect(mockHide).not.toHaveBeenCalled();
  jest.advanceTimersByTime(FRAME);
  expect(mockHide).toHaveBeenCalledTimes(1);
});

it("пока не готово — стоит, сколько бы ни ждали", () => {
  const { rerender } = renderHook(({ ready }) => useSplash(ready), { initialProps: { ready: false } });
  jest.advanceTimersByTime(5000);
  expect(mockHide).not.toHaveBeenCalled();
  rerender({ ready: true });
  jest.advanceTimersByTime(FRAME * 2);
  rerender({ ready: true });
  jest.advanceTimersByTime(5000);
  expect(mockHide).toHaveBeenCalledTimes(1);
});
