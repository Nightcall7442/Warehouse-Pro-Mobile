/**
 * «Геолокация выключена» над списком планов.
 *
 * Без разрешения визиты отмечались молча: точек нет, на карте у начальника
 * агента нет, проверка на подлог пишет визиты в подозрительные — с вычетом
 * из зарплаты. Агент узнавал об этом из зарплатной ведомости.
 */
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Linking, Platform } from "react-native";
import * as Location from "expo-location";
import { readFileSync } from "node:fs";
import { GpsOffHint } from "../components/plans/GpsOffHint";

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => {}), selectionAsync: jest.fn(async () => {}), notificationAsync: jest.fn(async () => {}),
  performAndroidHapticsAsync: jest.fn(async () => {}), AndroidHaptics: {},
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));
jest.mock("expo-router", () => ({
  // useFocusEffect в тесте — обычный эффект при монтировании.
  useFocusEffect: (cb: () => void | (() => void)) => { const { useEffect } = require("react"); useEffect(cb, [cb]); },
}));

const perm = Location.getForegroundPermissionsAsync as jest.Mock;

describe("GpsOffHint", () => {
  it("разрешения нет — подсказка видна и ведёт в настройки", async () => {
    perm.mockResolvedValueOnce({ status: "denied" });
    // В jsdom у Linking нет openSettings (react-native-web); на телефоне есть.
    const open = jest.fn(async () => {});
    (Linking as unknown as { openSettings?: () => Promise<void> }).openSettings = open;
    render(<GpsOffHint />);
    const hint = await screen.findByText(/Геолокация выключена/);
    fireEvent.click(hint);
    expect(open).toHaveBeenCalled();
  });

  it("разрешение есть — ничего не рисуется и НЕ запрашивается", async () => {
    perm.mockResolvedValueOnce({ status: "granted" });
    const ask = Location.requestForegroundPermissionsAsync as jest.Mock;
    render(<GpsOffHint />);
    await waitFor(() => expect(perm).toHaveBeenCalled());
    expect(screen.queryByText(/Геолокация выключена/)).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it("отказали не насовсем — по нажатию телефон спросит ещё раз, без похода в настройки", async () => {
    perm.mockResolvedValueOnce({ status: "undetermined", canAskAgain: true });
    const open = jest.fn(async () => {});
    (Linking as unknown as { openSettings?: () => Promise<void> }).openSettings = open;
    const ask = Location.requestForegroundPermissionsAsync as jest.Mock;
    ask.mockClear();
    render(<GpsOffHint />);
    fireEvent.click(await screen.findByText(/Геолокация выключена/));
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    expect(open).not.toHaveBeenCalled();
    // Разрешили — подсказка уходит сама.
    await waitFor(() => expect(screen.queryByText(/Геолокация выключена/)).toBeNull());
  });

  it("разрешение есть, но геолокация выключена в самом телефоне — сказано об этом", async () => {
    (Location.hasServicesEnabledAsync as jest.Mock).mockResolvedValueOnce(false);
    render(<GpsOffHint />);
    expect(await screen.findByText(/выключена в самом телефоне/)).toBeTruthy();
  });

  it("разрешено только примерное место — сказано, и телефон спросит про точное", async () => {
    // Место «в радиусе двух километров»: каждый визит выглядел отметкой не у магазина.
    perm.mockResolvedValue({ status: "granted", android: { accuracy: "coarse" } });
    const open = jest.fn(async () => {});
    (Linking as unknown as { openSettings?: () => Promise<void> }).openSettings = open;
    const ask = Location.requestForegroundPermissionsAsync as jest.Mock;
    const os = Platform.OS;
    (Platform as { OS: string }).OS = "android";
    ask.mockClear();
    render(<GpsOffHint />);
    fireEvent.click(await screen.findByText(/только примерное место/));
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    // Второй раз система окно не показывает — остаются настройки.
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    (Platform as { OS: string }).OS = os;
    perm.mockResolvedValue({ status: "granted" });
  });

  it("стоит над списком визитов", () => {
    expect(readFileSync("app/(tabs)/plan.tsx", "utf8")).toContain("<GpsOffHint />");
  });
});
