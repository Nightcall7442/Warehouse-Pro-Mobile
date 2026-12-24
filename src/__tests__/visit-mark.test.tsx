/**
 * Отметка визита (hooks/useVisitMark): что сказано человеку и ставится ли точка
 * на карту начальника. Точка — ровно одна на пройденный визит: без неё визит
 * выглядел подозрительным, а от второй на карте получался лишний заезд.
 */
jest.mock("../api", () => ({ API_BASE: "https://test.local", updatePlanStatus: jest.fn(), saveVisitPhoto: jest.fn(), uploadFile: jest.fn() }));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../lib/visit-ping", () => ({ sendVisitPing: jest.fn(async () => {}) }));
jest.mock("../lib/prepare-photo", () => ({ preparePhoto: jest.fn(async (uri: string) => ({ dataUrl: `data:${uri}` })) }));

import React from "react";
import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as api from "../api";
import type { Plan } from "../api";
import { useVisitMark } from "../hooks/useVisitMark";
import { sendVisitPing } from "../lib/visit-ping";
import { useAuthStore } from "../store/auth";
import { useToastStore } from "../store/toast";
import { useVisitQueue } from "../store/visit-queue";
import { signIn } from "../__mocks__/screen-doubles";

const apiMock = api as unknown as Record<string, jest.Mock>;
const picker = ImagePicker as unknown as Record<string, jest.Mock>;
const ping = sendVisitPing as jest.Mock;
const PLAN = { id: 5, shopId: 50, shopName: "Лавка", status: "planned", planDate: "2026-12-24" } as Plan;
const offline = () => new Error("Network Error");
const refusal = (text: string) => Object.assign(new Error(text), { serverRejected: true, forHumans: true });
const said = () => useToastStore.getState().toast?.message;

function mount() {
  const client = new QueryClient();
  client.setQueryData(["plans", "2026-12-24"], [PLAN, { ...PLAN, id: 6 }]);
  const { result } = renderHook(() => useVisitMark(), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
  return {
    mark: (...a: Parameters<typeof result.current.mark>) => act(async () => { await result.current.mark(...a); }),
    photo: (...a: Parameters<typeof result.current.markWithPhoto>) => act(async () => { await result.current.markWithPhoto(...a); }),
    result,
    plans: () => client.getQueryData<Plan[]>(["plans", "2026-12-24"])?.map(p => p.status),
  };
}

/** Каждый снимок — свой файл, как у настоящей камеры. */
let shot = 0;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  signIn("agent");
  useVisitQueue.setState({ actions: [], loaded: true, syncing: false });
  useToastStore.setState({ toast: null });
  apiMock.updatePlanStatus.mockReset().mockResolvedValue(undefined);
  apiMock.saveVisitPhoto.mockReset().mockResolvedValue(undefined);
  apiMock.uploadFile.mockReset().mockResolvedValue("https://s3/visit.jpg");
  picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true });
  picker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [{ uri: `file:///cache/${++shot}.jpg` }] });
});

it("пройден — визит в списке отмечен сразу, точка одна", async () => {
  const v = mount();
  await v.mark(PLAN, "visited", { noOrderReason: "closed" } as never);
  expect(apiMock.updatePlanStatus).toHaveBeenCalledWith(5, "visited", expect.any(String), { noOrderReason: "closed" });
  expect(v.plans()).toEqual(["visited", "planned"]);
  expect(ping).toHaveBeenCalledTimes(1);
});

it("без связи — сказано, что уйдёт сама; точка всё равно ставится: она ждёт в своём буфере", async () => {
  apiMock.updatePlanStatus.mockRejectedValue(offline());
  const v = mount();
  await v.mark(PLAN, "visited");
  expect(said()).toBe("Нет связи — отметка сохранена и уйдёт сама");
  expect(useVisitQueue.getState().actions).toMatchObject([{ planId: 5, shopName: "Лавка", failure: "offline" }]);
  expect(ping).toHaveBeenCalledTimes(1);
});

it("сервер отказал — его словами; ни точки, ни отметки в списке, ни записи в очереди", async () => {
  apiMock.updatePlanStatus.mockRejectedValue(refusal("План визита не найден"));
  const v = mount();
  await v.mark(PLAN, "visited");
  expect(said()).toBe("Отметка не сохранена: План визита не найден");
  expect(v.plans()).toEqual(["planned", "planned"]);
  expect(useVisitQueue.getState().actions).toEqual([]);
  expect(ping).not.toHaveBeenCalled();
});

it("отложен и возвращён в план — точки нет: агент туда не заходил", async () => {
  const v = mount();
  await v.mark(PLAN, "skipped");
  await v.mark(PLAN, "planned");
  expect(ping).not.toHaveBeenCalled();
});

it("вошедшего уже нет — сказано войти заново, а не «сохранена»", async () => {
  const v = mount();
  useAuthStore.setState({ user: null } as never);
  await v.mark(PLAN, "visited");
  expect(said()).toMatch(/Сессия закончилась — войдите заново/);
  expect(apiMock.updatePlanStatus).not.toHaveBeenCalled();
});

describe("с фото", () => {
  it("снимок уходит вместе с отметкой", async () => {
    const v = mount();
    await v.photo(PLAN);
    expect(apiMock.saveVisitPhoto).toHaveBeenCalledWith(5, "https://s3/visit.jpg", undefined, expect.any(String));
    expect(said()).toBe("Фото отправлено, визит отмечен");
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it("передумал снимать или камера не открылась — визит не тронут", async () => {
    const v = mount();
    picker.launchCameraAsync.mockResolvedValueOnce({ canceled: true, assets: null });
    await v.photo(PLAN);
    expect(said()).toBeUndefined();
    picker.launchCameraAsync.mockRejectedValueOnce(new Error("Camera is in use"));
    await v.photo(PLAN);
    expect(said()).toBe("Камера не открылась. Попробуйте ещё раз.");
    expect(useVisitQueue.getState().actions).toEqual([]);
    expect(v.result.current.busy.size).toBe(0);
  });

  it("камера запрещена — окно с дорогой в настройки", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false });
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await mount().photo(PLAN);
    expect(alert.mock.calls[0][0]).toBe("Нет доступа");
    expect((alert.mock.calls[0][2] as { text: string }[]).map(b => b.text)).toEqual(["Отмена", "Настройки"]);
    expect(apiMock.saveVisitPhoto).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it("без связи — и фото, и отметка на телефоне", async () => {
    apiMock.uploadFile.mockRejectedValue(offline());
    await mount().photo(PLAN);
    expect(said()).toBe("Нет связи — фото и отметка сохранены и уйдут сами");
    expect(useVisitQueue.getState().actions[0]).toMatchObject({ photoUri: `file:///cache/${shot}.jpg` });
  });
});
