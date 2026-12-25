/**
 * Экран «Геолокация»: согласие до вопроса, честный ответ после отправки.
 *
 * ── Согласие ────────────────────────────────────────────────────────────────
 *
 * Правило Google Play про геолокацию в фоне: заметное разъяснение ДО системного
 * запроса и согласие отдельным действием. Без него уже опубликованное
 * приложение СНИМАЮТ. Проверяется нажатием, а не текстом файла: раскрытие легко
 * «временно» обойти, отлаживая что-нибудь другое.
 *
 * ── Ответ ───────────────────────────────────────────────────────────────────
 *
 * «Проверьте, включён ли GPS» говорилось и тогда, когда координаты уже были, а
 * сломалась сеть: агент шёл чинить спутник. «Активно» горело по желанию
 * человека, а не потому, что телефон следит.
 *
 * Нарочные поломки: включать сразу с переключателя — падает «сначала
 * раскрытие»; показать «отправлена» на сохранённую точку — «нет связи».
 */
const mockRouter = { back: jest.fn(), push: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (cb: () => void | (() => void)) => { const { useEffect } = require("react"); useEffect(cb, [cb]); },
}));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../api", () => ({ saveLocation: jest.fn(), saveLocations: jest.fn() }));

import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { Linking } from "react-native";
import * as Location from "expo-location";
import * as api from "../api";
import GpsScreen from "../../app/(tabs)/gps";
import { stopBackgroundTracking } from "../backgroundLocation";
import { settle, showScreen, signIn } from "../__mocks__/screen-doubles";
import { useLangStore } from "../i18n";
import { useTrackStore } from "../store/tracking";

const save = api.saveLocations as jest.Mock;
const near = Location.getForegroundPermissionsAsync as jest.Mock;
const askNear = Location.requestForegroundPermissionsAsync as jest.Mock;
const always = Location.getBackgroundPermissionsAsync as jest.Mock;
const askAlways = Location.requestBackgroundPermissionsAsync as jest.Mock;
const start = Location.startLocationUpdatesAsync as jest.Mock;
const here = Location.getCurrentPositionAsync as jest.Mock;
const service = Location.hasServicesEnabledAsync as jest.Mock;

const share = () => fireEvent.click(screen.getByText("Поделиться геолокацией"));
const said = async (text: string | RegExp) => waitFor(() => expect(screen.getByTestId("gps-said").textContent).toMatch(text));
const flip = () => fireEvent.click(screen.getByTestId("gps-track").querySelector("input") ?? screen.getByRole("switch"));

beforeEach(async () => {
  await stopBackgroundTracking();
  jest.clearAllMocks();
  useLangStore.setState({ lang: "ru" });
  signIn("agent", { id: 7 });
  await AsyncStorage.clear();
  await AsyncStorage.setItem("gps_owner", "7");
  useTrackStore.setState({ wants: false, status: null });
  for (const p of [near, askNear, always, askAlways]) p.mockResolvedValue({ status: "granted" });
  service.mockResolvedValue(true);
  here.mockResolvedValue({ coords: { latitude: 41.3, longitude: 69.24, accuracy: 10 }, timestamp: Date.now() });
  start.mockResolvedValue(undefined);
  save.mockReset().mockResolvedValue(undefined);
});

describe("раскрытие стоит перед системным запросом", () => {
  beforeEach(() => { near.mockResolvedValue({ status: "undetermined" }); always.mockResolvedValue({ status: "undetermined" }); });

  it("сначала раскрытие, и только согласие спрашивает доступ", async () => {
    showScreen(<GpsScreen />);
    flip();
    expect(await screen.findByText(/свёрнут|экран выключен/)).toBeTruthy();
    await settle();
    expect(askNear).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Разрешаю"));
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    expect(askNear).toHaveBeenCalled();
    expect(await screen.findByText("Слежение работает")).toBeTruthy();
    // Включил — и сразу видит первую точку.
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  });

  it.each([
    ["нажал «Не сейчас»", () => fireEvent.click(screen.getByText("Не сейчас"))],
    // Мимо окна, «назад» и бросок вниз зовут одно и то же — «закрыть».
    ["закрыл окно, ничего не выбрав", () => fireEvent.click(screen.getByLabelText("Закрыть"))],
  ])("%s — ничего не включается и ни о чём не спрашивают", async (_what, leave) => {
    showScreen(<GpsScreen />);
    flip();
    await screen.findByText("Не сейчас");
    leave();
    await settle(400);
    expect(screen.queryByText("Не сейчас")).toBeNull();
    expect(askNear).not.toHaveBeenCalled();
    expect(askAlways).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    expect(useTrackStore.getState().wants).toBe(false);
  });

  it("выключение — сразу и без вопросов", async () => {
    useTrackStore.setState({ wants: true, status: { on: true, always: true, trouble: null } });
    showScreen(<GpsScreen />);
    flip();
    await waitFor(() => expect(useTrackStore.getState()).toMatchObject({ wants: false, status: null }));
    expect(screen.queryByText(/свёрнут/)).toBeNull();
  });
});

describe("слежение — как оно есть, а не как стоит переключатель", () => {
  const open = jest.fn(async () => {});
  beforeEach(() => { (Linking as unknown as { openSettings?: unknown }).openSettings = open; });

  it.each([
    [{ on: false, always: false, trouble: "permission" }, /Слежение стоит/, /не разрешает программе/],
    [{ on: false, always: true, trouble: "service" }, /Слежение стоит/, /выключена в самом телефоне/],
    [{ on: false, always: true, trouble: "failed" }, /только при открытой программе/, /раз в пять минут/],
    [{ on: false, always: true, trouble: "expo_go" }, /только при открытой программе/, /В Expo Go/],
    [{ on: true, always: false, trouble: null }, /пока программу не закрыли/, /Разрешить всегда/],
    [{ on: true, always: true, trouble: "rough" }, /только примерно/, /визиты не подтверждаются/],
  ] as const)("%o", async (status, title, text) => {
    useTrackStore.setState({ wants: true, status });
    showScreen(<GpsScreen />);
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByTestId("track-notice").textContent).toMatch(text);
    expect(screen.queryByText("Слежение работает")).toBeNull();
    await settle();
  });

  it("нет разрешения — отсюда же и в настройки", async () => {
    useTrackStore.setState({ wants: true, status: { on: false, always: false, trouble: "permission" } });
    showScreen(<GpsScreen />);
    fireEvent.click(screen.getByText("Открыть настройки"));
    expect(open).toHaveBeenCalled();
    await settle();
  });
});

describe("«Поделиться геолокацией»", () => {
  it("сервер принял — так и сказано, с точностью", async () => {
    showScreen(<GpsScreen />);
    share();
    await said("Геолокация отправлена");
    expect(screen.getByText("точность хорошая, ±10 м")).toBeTruthy();
    expect(save.mock.calls[0][0][0]).toMatchObject({ lat: 41.3, lng: 69.24 });
  });

  it("нет связи — точка цела, виновата связь, а не GPS", async () => {
    save.mockRejectedValue(new Error("Network Error"));
    showScreen(<GpsScreen />);
    share();
    await said("сохранена в телефоне и уйдёт сама");
    expect(screen.getByText(/Нет связи/)).toBeTruthy();
    expect(await screen.findByTestId("gps-waiting")).toBeTruthy();
    expect(screen.getByTestId("gps-waiting").textContent).toContain("1 точка");
    expect(screen.queryByText(/спутники|отправлена/)).toBeNull();
  });

  it("сервер не принял — не выдаётся за отправленную", async () => {
    save.mockRejectedValue(Object.assign(new Error("Координаты вне диапазона"), { response: { status: 400 }, forHumans: true }));
    showScreen(<GpsScreen />);
    share();
    await said("Сервер не принял точку");
    expect(screen.getByText("Координаты вне диапазона")).toBeTruthy();
  });

  it.each([
    ["не разрешено", () => { near.mockResolvedValue({ status: "denied" }); askNear.mockResolvedValue({ status: "denied" }); }, /Доступ к геолокации запрещён/, "Открыть настройки"],
    ["выключена в телефоне", () => { here.mockRejectedValue(new Error("off")); service.mockResolvedValue(false); }, /выключена в самом телефоне/, "Включить геолокацию"],
    ["под крышей", () => { here.mockRejectedValue(new Error("no fix")); }, /Не удалось определить/, null],
  ] as const)("%s — своё объяснение", async (_, spoil, title, button) => {
    spoil();
    showScreen(<GpsScreen />);
    share();
    await said(title);
    if (button) expect(screen.getByText(button)).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it("второе нажатие, пока ищем, вторую точку не снимает", async () => {
    let found!: (v: unknown) => void;
    here.mockReturnValue(new Promise(r => { found = r; }));
    showScreen(<GpsScreen />);
    const button = screen.getByText("Поделиться геолокацией");
    fireEvent.click(button);
    fireEvent.click(button);
    await act(async () => { found({ coords: { latitude: 41.3, longitude: 69.24, accuracy: 10 }, timestamp: Date.now() }); });
    await said("Геолокация отправлена");
    expect(here).toHaveBeenCalledTimes(1);
  });

  it("включил слежение, пока ищем, — та же точка, а не вторая рядом", async () => {
    let found!: (v: unknown) => void;
    here.mockReturnValue(new Promise(r => { found = r; }));
    showScreen(<GpsScreen />);
    share();
    flip();
    fireEvent.click(await screen.findByText("Разрешаю"));
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    await settle(20);
    await act(async () => { found({ coords: { latitude: 41.3, longitude: 69.24, accuracy: 10 }, timestamp: Date.now() }); });
    await said("Геолокация отправлена");
    expect(here).toHaveBeenCalledTimes(1);
  });
});
