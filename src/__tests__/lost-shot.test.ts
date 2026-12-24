/**
 * Снимок визита, сделанный, пока Android выгружал приложение из-под камеры.
 *
 * Телефон с малой памятью закрывает приложение, как только открылась камера.
 * Агент фотографировал полку, возвращался — а приложение начинало с нуля: ни
 * снимка, ни отметки, и визит оставался неотмеченным.
 *
 * Нарочные поломки: не сверять хозяина — падает «чужой»; не убирать запись —
 * падает «один раз»; не смотреть на давность — падает «вчерашний».
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const mockPending = jest.fn();
jest.mock("expo-image-picker", () => ({ getPendingResultAsync: (...args: unknown[]) => mockPending(...args) }));
jest.mock("../api", () => ({}));

import { forgetShot, recoverShot, rememberShot } from "../lib/lost-shot";
import { useVisitQueue } from "../store/visit-queue";

const AGENT = 10;
const shot = { canceled: false, assets: [{ uri: "file:///cam/7.jpg" }] };
const was = Platform.OS;

beforeEach(async () => {
  (Platform as { OS: string }).OS = "android";
  await AsyncStorage.clear();
  mockPending.mockReset().mockResolvedValue(shot);
  useVisitQueue.setState({ actions: [], loaded: true, syncing: false });
});
afterAll(() => { (Platform as { OS: string }).OS = was; });

it("снимок возвращается в очередь — с причиной и хозяином, и ровно один раз", async () => {
  await rememberShot({ planId: 5, ownerId: AGENT, choice: { noOrderReason: "closed" } as never });
  expect(await recoverShot(AGENT)).toBe(true);
  expect(useVisitQueue.getState().actions).toEqual([expect.objectContaining({ planId: 5, status: "visited", photoUri: "file:///cam/7.jpg", ownerId: AGENT, noOrder: { noOrderReason: "closed" } })]);
  expect(await recoverShot(AGENT)).toBe(false);
  expect(useVisitQueue.getState().actions).toHaveLength(1);
});

it("чужой снимок не берём и не выбрасываем: хозяин ещё войдёт", async () => {
  await rememberShot({ planId: 5, ownerId: AGENT });
  expect(await recoverShot(99)).toBe(false);
  expect(mockPending).not.toHaveBeenCalled();
  expect(await recoverShot(AGENT)).toBe(true);
});

it("камера закрылась как обычно — возвращать нечего", async () => {
  await rememberShot({ planId: 5, ownerId: AGENT });
  await forgetShot();
  expect(await recoverShot(AGENT)).toBe(false);
  expect(mockPending).not.toHaveBeenCalled();
});

it("вчерашний, отменённый и сорвавшийся — не визит", async () => {
  const now = jest.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-22T08:00:00Z"));
  await rememberShot({ planId: 5, ownerId: AGENT });
  now.mockRestore();
  expect(await recoverShot(AGENT)).toBe(false);
  for (const result of [{ canceled: true, assets: null }, null, { code: "E", message: "нет камеры" }]) {
    mockPending.mockResolvedValue(result);
    await rememberShot({ planId: 5, ownerId: AGENT });
    expect(await recoverShot(AGENT)).toBe(false);
  }
  expect(useVisitQueue.getState().actions).toEqual([]);
});

it("на iPhone приложение камеру переживает — ничего не пишем", async () => {
  (Platform as { OS: string }).OS = "ios";
  await rememberShot({ planId: 5, ownerId: AGENT });
  expect(await AsyncStorage.getAllKeys()).toEqual([]);
  expect(await recoverShot(AGENT)).toBe(false);
});
