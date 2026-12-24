/**
 * Телефон без служб Google: новые Huawei и часть Honor.
 *
 * Место на Android программа узнаёт через службу Google. Нет её — визит не
 * отмечался, точка магазина не ставилась, а сказано было «выйдите наружу».
 * Фоновое слежение при этом включалось и показывало «работает».
 *
 * Нарочные поломки: не спрашивать движок — падают первые; считать отказом
 * любую ошибку — «спутников не видно»; не проверять службу при слежении —
 * «не притворяется».
 */
const mockViews: { onMessage: (e: { nativeEvent: { data: string } }) => void; source: { html: string; baseUrl: string } }[] = [];
jest.mock("react-native-webview", () => ({ WebView: (props: never) => { mockViews.push(props); return null; } }));
jest.mock("../api", () => ({ API_BASE: "https://test.local", saveLocation: jest.fn(async () => {}), saveLocations: jest.fn(async () => {}) }));
jest.mock("../lib/visit-ping", () => ({ sendVisitPing: jest.fn(async () => {}) }));

import React from "react";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { act } from "@testing-library/react";
import { EngineLocator } from "../components/gps/EngineLocator";
import { keepTracking, stopBackgroundTracking } from "../backgroundLocation";
import { currentFix, knownGoogleless } from "../lib/fix";
import { pointNow } from "../lib/point-now";
import { sendVisitPing } from "../lib/visit-ping";
import { useTrackStore } from "../store/tracking";
import { settle, showScreen } from "../__mocks__/screen-doubles";

const google = Location.getCurrentPositionAsync as jest.Mock;
const NO_GOOGLE = new Error("Location request has been rejected: 17: API: LocationServices.API is not available on this device. Connection failed with: ConnectionResult{statusCode=SERVICE_MISSING}");
const says = (at: unknown) => act(async () => { mockViews.at(-1)!.onMessage({ nativeEvent: { data: typeof at === "string" ? at : JSON.stringify(at) } }); });
const real = Platform.OS;

beforeEach(async () => {
  mockViews.length = 0;
  Object.assign(Platform, { OS: "android" });
  await AsyncStorage.clear();
  await AsyncStorage.setItem("gps_owner", "7");
  (sendVisitPing as jest.Mock).mockClear();
});
afterEach(() => { Object.assign(Platform, { OS: real }); });

it("спутников не видно — это не «нет Google»: движок не зовём", async () => {
  google.mockRejectedValueOnce(new Error("Current location is unavailable"));
  showScreen(<EngineLocator />);
  expect(await currentFix({}, 1000)).toBeNull();
  expect(mockViews).toHaveLength(0);
  expect(knownGoogleless()).toBe(false);
});

it("слежение не притворяется, что работает: точка раз в пять минут, пока открыто", async () => {
  await AsyncStorage.setItem("gps_auto_track:7", "true");
  jest.useFakeTimers({ doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] });
  // Android слежение включает — и молчит: что точек не будет, выясняется отдельным вопросом.
  google.mockRejectedValue(NO_GOOGLE);
  await keepTracking(7);
  await act(async () => {});
  await keepTracking(7);
  expect(useTrackStore.getState().status).toEqual({ on: false, always: true, trouble: "google" });
  jest.advanceTimersByTime(5 * 60_000);
  expect(sendVisitPing).toHaveBeenCalledTimes(1);
  await stopBackgroundTracking();
  jest.useRealTimers();
});

it("служб Google нет — место говорит движок телефона, и его хватает для отметки", async () => {
  google.mockRejectedValue(NO_GOOGLE);
  showScreen(<EngineLocator />);
  expect(mockViews).toHaveLength(0);
  const found = pointNow({ ask: false, waitMs: 5000 });
  await settle();
  expect(mockViews.at(-1)!.source.baseUrl).toBe("https://test.local");
  expect(mockViews.at(-1)!.source.html).toContain("navigator.geolocation.getCurrentPosition");
  await says({ latitude: 41.31, longitude: 69.25, accuracy: 22, at: 1_790_000_000_000 });
  expect(await found).toMatchObject({ lat: 41.31, lng: 69.25, accuracy: 22 });
});

it("спросили двое сразу — страница одна, ответ обоим; дальше Google не спрашиваем", async () => {
  google.mockClear();
  showScreen(<EngineLocator />);
  const both = Promise.all([currentFix({}, 5000), currentFix({}, 5000)]);
  await settle();
  await says({ latitude: 41.31, longitude: 69.25, accuracy: 22, at: 1 });
  expect((await both).map(f => f?.coords.latitude)).toEqual([41.31, 41.31]);
  expect(google).not.toHaveBeenCalled();
});

it.each([["отказал", null], ["ответил не тем", "<html>"], ["без координат", { accuracy: 3 }]])("движок %s — «не нашлось», а не сбой", async (_, answer) => {
  showScreen(<EngineLocator />);
  const found = currentFix({}, 5000);
  await settle();
  await says(answer);
  expect(await found).toBeNull();
});

it("промолчал — ждём не дольше отведённого", async () => {
  showScreen(<EngineLocator />);
  expect(await currentFix({}, 30)).toBeNull();
});
