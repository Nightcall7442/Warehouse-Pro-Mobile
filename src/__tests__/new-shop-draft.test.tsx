/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Анкета нового магазина переживает закрытие приложения.
 *
 * Было: фото магазина снимает камера телефона, и телефон с малой памятью
 * закрывает приложение, пока человек снимает. Он возвращался на главную — ни
 * названия, ни места, ни снимка, — а без магазина заказ на новую точку не
 * оформить. Теперь анкета лежит на телефоне, пока магазин не создан.
 *
 * Нарочные поломки: не стирать созданный — падает «создан»; не сверять
 * хозяина — «сменщик»; спрашивать и после камеры — «из камеры»; новый ключ у
 * продолженного — «тот же магазин».
 */
const mockRoute: Record<string, string> = {};
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
const mockGuard: { dirty: boolean; leave: (() => void) | null; went: jest.Mock } = { dirty: false, leave: null, went: jest.fn() };
jest.mock("expo-router", () => ({ get router() { return mockRouter; }, useRouter: () => mockRouter, useLocalSearchParams: () => mockRoute, useFocusEffect: (cb: () => void) => { const { useEffect } = require("react"); useEffect(() => cb(), [cb]); } }));
jest.mock("expo-router/react-navigation", () => ({
  useNavigation: () => ({ dispatch: mockGuard.went, setOptions: jest.fn() }),
  usePreventRemove: (dirty: boolean, asked: (e: any) => void) => { mockGuard.dirty = dirty; mockGuard.leave = () => asked({ data: { action: "back" } }); },
}));
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => {}), selectionAsync: jest.fn(async () => {}), notificationAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: {}, NotificationFeedbackType: {}, performAndroidHapticsAsync: jest.fn(async () => {}), AndroidHaptics: {},
}));
jest.mock("../lib/prepare-photo", () => ({ preparePhoto: jest.fn(async (uri: string) => ({ dataUrl: `data:${uri}` })) }));
jest.mock("../api", () => ({ API_BASE: "https://test.local", uploadFile: jest.fn(), createShop: jest.fn(), getTerritories: jest.fn(async () => []) }));

import React from "react";
import { Alert, AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as Picker from "expo-image-picker";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import NewShopScreen from "../../app/shop/new";
import { answer, settle, showScreen, signIn } from "../__mocks__/screen-doubles";
import { recoverShot } from "../lib/lost-shot";
import { useShopQueue } from "../store/shop-queue";
import { useToastStore } from "../store/toast";

const api = require("../api") as Record<"uploadFile" | "createShop", jest.Mock>;
const camera = Picker.launchCameraAsync as jest.Mock, pending = Picker.getPendingResultAsync as jest.Mock;
const os = Platform.OS;
const AGENT = 7;
const type = (id: string, value: string) => fireEvent.change(screen.getByTestId(`shop-${id}`), { target: { value } });
const value = (id: string) => screen.getByTestId<HTMLInputElement>(`shop-${id}`).value;
const toast = () => useToastStore.getState().toast?.message ?? "";
const drafts = async () => (await AsyncStorage.getAllKeys()).filter(k => k.startsWith("shop_draft"));
const open = async (params: Record<string, string> = {}) => { Object.assign(mockRoute, params); const shown = showScreen(<NewShopScreen />); await settle(); return shown; };
/** Ответить на «Продолжить анкету?». */
const goOn = async () => { const buttons = alert.mock.calls.at(-1)![2] as any[]; await act(async () => { buttons.find(b => b.text === "Продолжить").onPress(); }); await settle(); };

let alert: jest.SpyInstance;
let toBack: (s: string) => void = () => {};
let app: jest.SpyInstance;
/** Камера открылась поверх нас, и телефон закрыл приложение: экрана нет, ответа камеры никто не ждёт. */
const killed = async (shown: { unmount: () => void }) => {
  await act(async () => { toBack("background"); });
  await settle();
  const kept = await AsyncStorage.multiGet(await AsyncStorage.getAllKeys());
  shown.unmount();
  await settle();
  // Закрытие не даёт приложению дописать: на диске — что успело лечь до камеры.
  await AsyncStorage.clear();
  await AsyncStorage.multiSet(kept as [string, string][]);
  alert.mockClear();
};

beforeEach(async () => {
  await AsyncStorage.clear();
  for (const k of Object.keys(mockRoute)) delete mockRoute[k];
  Object.assign(mockGuard, { dirty: false, leave: null });
  jest.clearAllMocks();
  (Platform as { OS: string }).OS = "android";
  signIn("agent", { id: AGENT });
  useToastStore.setState({ toast: null } as never);
  useShopQueue.setState({ shops: [], loaded: true, syncing: false });
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  app = jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, fn: (s: string) => void) => { toBack = fn; return { remove: () => {} }; }) as never);
  (Location.getForegroundPermissionsAsync as jest.Mock).mockResolvedValue({ status: "granted" });
  (Location.getCurrentPositionAsync as jest.Mock).mockResolvedValue({ coords: { latitude: 41.5506, longitude: 60.6317, accuracy: 12 }, timestamp: Date.now() });
  (Picker.requestCameraPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });
  api.uploadFile.mockReset().mockResolvedValue("https://s3/a.jpg");
  api.createShop.mockReset().mockResolvedValue({ id: 9 });
});
afterEach(() => { (Platform as { OS: string }).OS = os; alert.mockRestore(); app.mockRestore(); });

/** Набрали имя, телефон и место, открыли камеру — а она не вернулась. */
async function shooting() {
  const shown = await open();
  type("name", "Хумо");
  type("phone", "+998901112233");
  fireEvent.click(screen.getByTestId("shop-point"));
  await settle();
  camera.mockReturnValueOnce(new Promise(() => {}));
  alert.mockImplementationOnce((_t: string, _m: string, buttons: any[]) => { buttons[0].onPress(); });
  fireEvent.click(screen.getByTestId("shop-photo"));
  await settle();
  expect(camera).toHaveBeenCalledTimes(1);
  return shown;
}

it("телефон закрыл приложение из-под камеры — анкета открывается сама, со всем набранным и снимком", async () => {
  await killed(await shooting());
  pending.mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file:///cam/shop.jpg" }] });
  expect(await recoverShot(AGENT)).toBe("shop");

  await open({ resume: "1" });
  // Из камеры человек вернулся в анкету, а не к вопросу о ней.
  expect(alert).not.toHaveBeenCalled();
  expect(toast()).toMatch(/Всё набранное на месте/);
  expect([value("name"), value("phone")]).toEqual(["Хумо", "+998901112233"]);
  expect(screen.getByText("Место найдено, точность ±12 м")).toBeTruthy();
  fireEvent.click(screen.getByTestId("shop-create"));
  await waitFor(() => expect(api.createShop).toHaveBeenCalledTimes(1));
  expect(api.createShop.mock.calls[0][0]).toMatchObject({ name: "Хумо", phone: "+998901112233", gpsLat: "41.55060000", gpsLng: "60.63170000", photoUrl: "https://s3/a.jpg" });
});

it("открыли приложение потом — «Новый магазин» предлагает продолжить, и это тот же магазин", async () => {
  await killed(await shooting());
  const before = JSON.parse((await AsyncStorage.getItem(`shop_draft:${AGENT}`))!) as { key: string };

  await open();
  expect(alert.mock.calls[0].slice(0, 2)).toEqual(["Продолжить анкету?", "Магазин «Хумо» остался незаконченным."]);
  expect(value("name")).toBe("");
  await goOn();
  expect(value("name")).toBe("Хумо");
  fireEvent.click(screen.getByTestId("shop-create"));
  await waitFor(() => expect(api.createShop).toHaveBeenCalledWith(expect.objectContaining({ name: "Хумо", idempotencyKey: before.key })));
});

it("«Начать заново» — пустая анкета, и прежнюю больше не предлагают", async () => {
  await killed(await shooting());
  const first = await open();
  expect(answer(alert, false)).toBe("Продолжить анкету?");
  await settle();
  expect(value("name")).toBe("");
  expect(await drafts()).toEqual([]);
  first.unmount();
  alert.mockClear();
  await open();
  expect(alert).not.toHaveBeenCalled();
});

it("магазин создан — анкеты на телефоне больше нет", async () => {
  await open();
  type("name", "Хумо");
  await act(async () => { toBack("background"); });
  await settle();
  expect(await drafts()).toEqual([`shop_draft:${AGENT}`]);
  fireEvent.click(screen.getByTestId("shop-create"));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  await settle();
  expect(await drafts()).toEqual([]);
});

it("человек сам решил выйти без сохранения — не предлагаем то, от чего он отказался", async () => {
  const shown = await open();
  type("name", "Хумо");
  await act(async () => { toBack("background"); });
  await settle();
  act(() => mockGuard.leave!());
  expect(answer(alert, true)).toBe("Выйти без сохранения?");
  expect(mockGuard.went).toHaveBeenCalledWith("back");
  shown.unmount();
  await settle();
  expect(await drafts()).toEqual([]);
});

it("продолженную анкету молча не закрыть: набранное в ней только здесь", async () => {
  await killed(await shooting());
  await open();
  expect(mockGuard.dirty).toBe(false);
  await goOn();
  expect(mockGuard.dirty).toBe(true);
});

it("сменщик на том же телефоне чужую анкету не видит, а хозяину она остаётся", async () => {
  await killed(await shooting());
  signIn("agent", { id: 8 });
  (await open()).unmount();
  expect(alert).not.toHaveBeenCalled();
  signIn("agent", { id: AGENT });
  await open();
  expect(alert).toHaveBeenCalledTimes(1);
});
