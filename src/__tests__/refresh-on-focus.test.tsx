/**
 * Вернулись на вкладку — цифры перечитаны; ушли на секунду и вернулись — нет.
 *
 * Нарочные поломки: убрать пропуск первого показа — падает «первый показ»;
 * убрать срок — «через секунду».
 */
let mockFocus: () => void = () => {};
jest.mock("expo-router", () => ({
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    useEffect(() => { mockFocus = () => { cb(); }; cb(); }, [cb]);
  },
}));

import React from "react";
import { act, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useRefreshOnFocus } from "../hooks/useRefreshOnFocus";

const read = jest.fn(async () => 1);
const other = jest.fn(async () => 2);
const KEYS = [["mine"]];
function Screen({ olderThan }: { olderThan?: number }) {
  useQuery({ queryKey: ["mine", 7], queryFn: read, staleTime: Infinity });
  useQuery({ queryKey: ["other"], queryFn: other, staleTime: Infinity });
  useRefreshOnFocus(KEYS, olderThan);
  return null;
}
const tick = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

beforeEach(() => { jest.useFakeTimers({ now: new Date("2026-12-24T06:00:00Z") }); read.mockClear(); other.mockClear(); });
afterEach(() => { jest.useRealTimers(); });

const show = async (olderThan?: number) => {
  render(<QueryClientProvider client={new QueryClient()}><Screen olderThan={olderThan} /></QueryClientProvider>);
  await tick(5);
};

it("первый показ не спрашивает дважды; возврат перечитывает свои ключи и не трогает чужие", async () => {
  await show();
  expect(read).toHaveBeenCalledTimes(1);
  await tick(60_000);
  act(() => { mockFocus(); });
  await tick(5);
  expect(read).toHaveBeenCalledTimes(2);
  expect(other).toHaveBeenCalledTimes(1);
});

it("вернулись через секунду — прочитанное ещё свежее, интернет не тратим", async () => {
  await show();
  await tick(1_000);
  act(() => { mockFocus(); });
  await tick(5);
  expect(read).toHaveBeenCalledTimes(1);
});

it("большому списку срок свой", async () => {
  await show(120_000);
  await tick(60_000);
  act(() => { mockFocus(); });
  await tick(5);
  expect(read).toHaveBeenCalledTimes(1);
  await tick(70_000);
  act(() => { mockFocus(); });
  await tick(5);
  expect(read).toHaveBeenCalledTimes(2);
});
