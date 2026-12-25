/**
 * Снимок, сделанный, пока Android выгружал приложение из-под камеры.
 *
 * Телефон с малой памятью закрывает приложение, как только открылась камера.
 * Агент фотографировал полку, возвращался — а приложение начинало с нуля: ни
 * снимка, ни отметки, и визит оставался неотмеченным.
 *
 * Нарочные поломки: не сверять хозяина — падает «чужой»; не убирать запись —
 * падает «один раз»; не смотреть на давность — падает «вчерашний»; брать из
 * кэша любой файл — падает «приложение закрыли целиком».
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const mockPending = jest.fn();
jest.mock("expo-image-picker", () => ({ getPendingResultAsync: (...args: unknown[]) => mockPending(...args) }));
/** Папка камеры: имя → размер и секунды, как отвечает телефон. */
let mockCache: Record<string, { size: number; at: number }> | null = null;
jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  documentDirectory: null,
  readDirectoryAsync: async (dir: string) => { if (!mockCache || dir !== "file:///cache/ImagePicker/") throw new Error("папки нет"); return Object.keys(mockCache); },
  getInfoAsync: async (uri: string) => {
    const file = mockCache?.[uri.slice("file:///cache/ImagePicker/".length)];
    return file ? { exists: true, uri, size: file.size, isDirectory: false, modificationTime: file.at } : { exists: false, uri, isDirectory: false };
  },
}));
jest.mock("../api", () => ({}));

import { forgetShot, recoverShot, rememberShot } from "../lib/lost-shot";
import { EMPTY_SHOP, type ShopDraft } from "../lib/shop-input";
import { loadUserDraft, saveUserDraft, shopDraftSlot } from "../lib/user-draft";
import { useVisitQueue } from "../store/visit-queue";

const AGENT = 10;
const shot = { canceled: false, assets: [{ uri: "file:///cam/7.jpg" }] };
const was = Platform.OS;

beforeEach(async () => {
  (Platform as { OS: string }).OS = "android";
  await AsyncStorage.clear();
  mockPending.mockReset().mockResolvedValue(shot);
  mockCache = null;
  useVisitQueue.setState({ actions: [], loaded: true, syncing: false });
});
afterAll(() => { (Platform as { OS: string }).OS = was; });

it("снимок возвращается в очередь — с причиной и хозяином, и ровно один раз", async () => {
  await rememberShot({ planId: 5, ownerId: AGENT, choice: { noOrderReason: "closed" } as never });
  expect(await recoverShot(AGENT)).toBe("visit");
  expect(useVisitQueue.getState().actions).toEqual([expect.objectContaining({ planId: 5, status: "visited", photoUri: "file:///cam/7.jpg", ownerId: AGENT, noOrder: { noOrderReason: "closed" } })]);
  expect(await recoverShot(AGENT)).toBeNull();
  expect(useVisitQueue.getState().actions).toHaveLength(1);
});

it("чужой снимок не берём и не выбрасываем: хозяин ещё войдёт", async () => {
  await rememberShot({ planId: 5, ownerId: AGENT });
  expect(await recoverShot(99)).toBeNull();
  expect(mockPending).not.toHaveBeenCalled();
  expect(await recoverShot(AGENT)).toBe("visit");
});

it("камера закрылась как обычно — возвращать нечего", async () => {
  await rememberShot({ planId: 5, ownerId: AGENT });
  await forgetShot();
  expect(await recoverShot(AGENT)).toBeNull();
  expect(mockPending).not.toHaveBeenCalled();
});

it("вчерашний, отменённый и сорвавшийся — не визит", async () => {
  const now = jest.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-22T08:00:00Z"));
  await rememberShot({ planId: 5, ownerId: AGENT });
  now.mockRestore();
  expect(await recoverShot(AGENT)).toBeNull();
  for (const result of [{ canceled: true, assets: null }, null, { code: "E", message: "нет камеры" }]) {
    mockPending.mockResolvedValue(result);
    await rememberShot({ planId: 5, ownerId: AGENT });
    expect(await recoverShot(AGENT)).toBeNull();
  }
  expect(useVisitQueue.getState().actions).toEqual([]);
});

describe("приложение закрыли целиком: ответа камеры нет, а файл она записала", () => {
  const sec = () => Date.now() / 1000;
  beforeEach(() => { mockPending.mockResolvedValue(null); });

  it("берём снимок этой камеры, а не прошлый и не пустой", async () => {
    mockCache = { "old.jpeg": { size: 900, at: sec() - 60 } };
    await rememberShot({ planId: 5, ownerId: AGENT });
    mockCache = { ...mockCache, "first.jpeg": { size: 700, at: sec() + 4 }, "last.jpeg": { size: 800, at: sec() + 9 }, "empty.jpeg": { size: 0, at: sec() + 12 } };
    expect(await recoverShot(AGENT)).toBe("visit");
    expect(useVisitQueue.getState().actions).toEqual([expect.objectContaining({ planId: 5, status: "visited", photoUri: "file:///cache/ImagePicker/last.jpeg" })]);
  });

  it("из камеры вышли ни с чем — визит не закрывается", async () => {
    mockCache = { "old.jpeg": { size: 900, at: sec() - 60 }, "empty.jpeg": { size: 0, at: sec() + 1 } };
    await rememberShot({ planId: 5, ownerId: AGENT });
    expect(await recoverShot(AGENT)).toBeNull();
    expect(useVisitQueue.getState().actions).toEqual([]);
  });
});

it("на iPhone приложение камеру переживает — ничего не пишем", async () => {
  (Platform as { OS: string }).OS = "ios";
  await rememberShot({ planId: 5, ownerId: AGENT });
  expect(await AsyncStorage.getAllKeys()).toEqual([]);
  expect(await recoverShot(AGENT)).toBeNull();
});

describe("фото нового магазина", () => {
  const slot = shopDraftSlot(AGENT);
  const draft: ShopDraft = { form: { ...EMPTY_SHOP, name: "Хумо" }, photo: null, point: { gpsLat: "41.5", gpsLng: "60.6" }, key: "к-1" };

  it("ложится в анкету, а набранное в ней цело", async () => {
    await saveUserDraft(slot, draft);
    await rememberShot({ ownerId: AGENT, shop: true });
    expect(await recoverShot(AGENT)).toBe("shop");
    expect(await loadUserDraft<ShopDraft>(slot)).toMatchObject({ ...draft, photo: { uri: "file:///cam/7.jpg" } });
    expect(useVisitQueue.getState().actions).toEqual([]);
  });

  it("набрать ничего не успели — анкета с одним снимком", async () => {
    await rememberShot({ ownerId: AGENT, shop: true });
    expect(await recoverShot(AGENT)).toBe("shop");
    expect(await loadUserDraft<ShopDraft>(slot)).toMatchObject({ form: EMPTY_SHOP, photo: { uri: "file:///cam/7.jpg" }, key: expect.any(String) });
  });

  it("снимать передумал — анкета открывается без снимка; через час — только ждёт", async () => {
    mockPending.mockResolvedValue(null);
    await saveUserDraft(slot, draft);
    await rememberShot({ ownerId: AGENT, shop: true });
    expect(await recoverShot(AGENT)).toBe("shop");
    expect(await loadUserDraft<ShopDraft>(slot)).toMatchObject(draft);

    await rememberShot({ ownerId: AGENT, shop: true });
    const later = Date.now() + 60 * 60 * 1000;
    const now = jest.spyOn(Date, "now").mockReturnValue(later);
    expect(await recoverShot(AGENT)).toBeNull();
    expect(await loadUserDraft<ShopDraft>(slot)).toMatchObject(draft);
    now.mockRestore();
  });

  it("ничего не набрал и не снял — открывать нечего", async () => {
    mockPending.mockResolvedValue(null);
    await rememberShot({ ownerId: AGENT, shop: true });
    expect(await recoverShot(AGENT)).toBeNull();
  });
});
