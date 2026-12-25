/**
 * «Рядом»: сначала быстрый ответ по вышкам и Wi-Fi, а не вышло — спутники.
 *
 * Искали только по вышкам. За городом это километр-другой, и «ближайшие»
 * магазины стояли не в том порядке; в телефоне, где Google запрещено уточнять
 * место, не находилось ничего, хотя спутники были.
 *
 * Окно Google «включите точность» — только по нажатию человека. Само оно вставало
 * поверх «Магазинов» при каждом заходе, и «Нет, спасибо» ничего не меняло.
 *
 * Нарочные поломки: не спрашивать спутники — падают первые два; спрашивать их
 * всегда — «место уже хорошее»; не передать, что окно нельзя, — «окно Google»;
 * ждать ответа от выключенной геолокации — «выключена».
 */
import * as Location from "expo-location";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useLocation } from "../hooks/useLocation";

const here = Location.getCurrentPositionAsync as jest.Mock;
const last = Location.getLastKnownPositionAsync as jest.Mock;
const at = (latitude: number, accuracy: number) => ({ coords: { latitude, longitude: 69.24, accuracy }, timestamp: Date.now() });
const status = Location.getProviderStatusAsync as jest.Mock;
const services = Location.hasServicesEnabledAsync as jest.Mock;
const windows = () => here.mock.calls.map(([o]) => (o as { mayShowUserSettingsDialog?: boolean }).mayShowUserSettingsDialog !== false);
const asked = () => here.mock.calls.map(([o]) => (o as { accuracy: number }).accuracy);
const { Balanced, High } = Location.Accuracy;

beforeEach(() => { here.mockReset(); last.mockReset().mockResolvedValue(null); status.mockReset().mockResolvedValue({ locationServicesEnabled: true, networkAvailable: true }); services.mockReset().mockResolvedValue(true); });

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

it("окно Google само не встаёт: при входе вышки выключены — сразу спутники; по нажатию — предлагаем включить, один раз", async () => {
  status.mockResolvedValue({ locationServicesEnabled: true, networkAvailable: false });
  here.mockRejectedValue(new Error("Location request failed due to unsatisfied device settings"));
  const { result } = renderHook(() => useLocation());
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(asked()).toEqual([High]);
  expect(windows()).toEqual([false]);
  here.mockClear();
  await act(async () => { await result.current.refresh(); });
  expect(asked()).toEqual([Balanced, High]);
  expect(windows()).toEqual([true, false]);
});

it("геолокация выключена в телефоне — говорим это сразу, а не ищем полминуты", async () => {
  status.mockResolvedValue({ locationServicesEnabled: false, networkAvailable: false });
  services.mockResolvedValue(false);
  const { result } = renderHook(() => useLocation());
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(here).not.toHaveBeenCalled();
  expect(result.current).toMatchObject({ off: true, denied: false, error: "Геолокация в телефоне выключена" });
  // По нажатию «Включить» — окно; включили, и место нашлось.
  here.mockResolvedValue(at(41.3, 20)); services.mockResolvedValue(true);
  await act(async () => { await result.current.refresh(); });
  expect(windows()).toEqual([true]);
  expect(result.current).toMatchObject({ off: false, error: null, location: { latitude: 41.3 } });
});

it("спутников нет, есть только примерное — лучше оно, чем ничего", async () => {
  here.mockImplementation(async ({ accuracy }: { accuracy: number }) => { if (accuracy === High) throw new Error("Current location is unavailable"); return at(41.3, 1400); });
  const { result } = renderHook(() => useLocation());
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.location).toMatchObject({ latitude: 41.3, accuracy: 1400 });
  expect(result.current.error).toBeNull();
});
