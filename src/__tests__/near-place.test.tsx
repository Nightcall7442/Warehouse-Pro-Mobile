/**
 * «Рядом»: сначала быстрый ответ по вышкам и Wi-Fi, а не вышло — спутники.
 *
 * Искали только по вышкам. За городом это километр-другой, и «ближайшие»
 * магазины стояли не в том порядке; в телефоне, где Google запрещено уточнять
 * место, не находилось ничего, хотя спутники были.
 *
 * Нарочные поломки: не спрашивать спутники — падают первые два; спрашивать их
 * всегда — «место уже хорошее».
 */
import * as Location from "expo-location";
import { renderHook, waitFor } from "@testing-library/react";
import { useLocation } from "../hooks/useLocation";

const here = Location.getCurrentPositionAsync as jest.Mock;
const last = Location.getLastKnownPositionAsync as jest.Mock;
const at = (latitude: number, accuracy: number) => ({ coords: { latitude, longitude: 69.24, accuracy }, timestamp: Date.now() });
const asked = () => here.mock.calls.map(([o]) => (o as { accuracy: number }).accuracy);
const { Balanced, High } = Location.Accuracy;

beforeEach(() => { here.mockReset(); last.mockReset().mockResolvedValue(null); });

it("по вышкам вышел километр — спрашиваем спутники и берём их ответ", async () => {
  here.mockImplementation(async ({ accuracy }: { accuracy: number }) => (accuracy === High ? at(41.35, 8) : at(41.3, 1400)));
  const { result } = renderHook(() => useLocation());
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(asked()).toEqual([Balanced, High]);
  expect(result.current.location).toMatchObject({ latitude: 41.35, accuracy: 8 });
});

it("вышки молчат — место всё равно находится", async () => {
  here.mockImplementation(async ({ accuracy }: { accuracy: number }) => { if (accuracy !== High) throw new Error("Current location is unavailable"); return at(41.35, 8); });
  const { result } = renderHook(() => useLocation());
  await waitFor(() => expect(result.current.location).toMatchObject({ latitude: 41.35 }));
  expect(result.current.error).toBeNull();
});

it("место уже хорошее — спутники не будим", async () => {
  here.mockResolvedValue(at(41.3, 30));
  const { result } = renderHook(() => useLocation());
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(asked()).toEqual([Balanced]);
});

it("под крышей молчат и те и другие — годится место минутной давности, сразу", async () => {
  here.mockRejectedValue(new Error("Current location is unavailable"));
  last.mockResolvedValue(at(41.29, 60));
  const { result } = renderHook(() => useLocation());
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(asked()).toEqual([Balanced]);
  expect(result.current.location).toMatchObject({ latitude: 41.29 });
});

it("спутников нет, есть только примерное — лучше оно, чем ничего", async () => {
  here.mockImplementation(async ({ accuracy }: { accuracy: number }) => { if (accuracy === High) throw new Error("Current location is unavailable"); return at(41.3, 1400); });
  const { result } = renderHook(() => useLocation());
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.location).toMatchObject({ latitude: 41.3, accuracy: 1400 });
  expect(result.current.error).toBeNull();
});
