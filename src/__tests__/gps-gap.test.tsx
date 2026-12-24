/**
 * Обрыв слежения: телефон закрыл программу в кармане, а человек ехал дальше.
 *
 * Xiaomi, Oppo, Vivo, Huawei закрывают всё, что не на экране. Человек об этом
 * не знал, на карте у начальника — дыра в полдня. Теперь приложение замечает
 * это само и говорит, что включить именно на этом телефоне.
 *
 * Нарочные поломки: не смотреть на расстояние — падает «пролежал на столе»; не
 * смотреть, включали ли слежение, — «выключали сами»; не сверять хозяина —
 * «сменщику»; затирать прошлую точку до сравнения — первый же.
 */
const mockRouter = { push: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("../api", () => ({ saveLocation: jest.fn(async () => {}), saveLocations: jest.fn(async () => {}) }));

import React from "react";
import { Linking, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Battery from "expo-battery";
import { fireEvent, screen } from "@testing-library/react";
import { PhoneCare } from "../components/gps/PhoneCare";
import { TrackGapNote } from "../components/gps/TrackGapNote";
import { useLangStore } from "../i18n";
import { careSteps } from "../lib/phone-care";
import { markRunning, readGap } from "../lib/track-gap";
import { sendPoints } from "../lib/track-points";
import { useTrackStore } from "../store/tracking";
import { settle, showScreen } from "../__mocks__/screen-doubles";

/** Подменяются только часы: таймеры настоящие, иначе экран не дождётся ответов. */
const EVERY = ["nextTick", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout", "queueMicrotask", "performance", "hrtime", "requestAnimationFrame", "cancelAnimationFrame", "requestIdleCallback", "cancelIdleCallback"] as const;
const T0 = new Date(2026, 11, 24, 10, 0).getTime();
const clockAt = (min: number) => jest.setSystemTime(T0 + min * 60_000);
/** Точка в T0 + min минут, km километров к северу от первой. */
const point = async (min: number, km: number, accuracy = 10) => {
  clockAt(min);
  await sendPoints({ lat: 41.3 + km / 111.2, lng: 69.24, accuracy, recordedAt: new Date(T0 + min * 60_000).toISOString() });
};
const gap = () => useTrackStore.getState().gap;

beforeEach(async () => {
  jest.useFakeTimers({ now: T0 - 60_000, doNotFake: [...EVERY] });
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await AsyncStorage.setItem("gps_owner", "7");
  useTrackStore.setState({ wants: true, status: null, gap: null });
  useLangStore.setState({ lang: "ru" });
  await markRunning(true);
});
afterEach(() => { jest.useRealTimers(); });

describe("что считается обрывом", () => {
  it("полтора часа тишины, а человек уже в другом районе", async () => {
    await point(0, 0);
    await point(95, 6);
    expect(gap()).toEqual({ ownerId: 7, from: T0, to: T0 + 95 * 60_000, km: 6 });
    // И после перезапуска приложения сказано то же.
    expect(await readGap(7)).toEqual(gap());
  });

  it("телефон пролежал на столе — терять было нечего", async () => {
    await point(0, 0);
    await point(300, 0.2);
    expect(gap()).toBeNull();
  });

  it("ехал и отмечался раз в две минуты — всё в порядке", async () => {
    for (const min of [0, 2, 4, 24]) await point(min, min);
    expect(gap()).toBeNull();
  });

  it("слежение выключали сами — это не телефон виноват", async () => {
    await point(0, 0);
    await markRunning(false);
    clockAt(90);
    await markRunning(true);
    await point(95, 6);
    expect(gap()).toBeNull();
  });

  it("обе точки приблизительные — уехал он или телефон ошибся, не понять", async () => {
    await point(0, 0, 400);
    await point(95, 1.2, 400);
    expect(gap()).toBeNull();
  });

  it("сменщику чужой обрыв не показан, и вчерашний — тоже", async () => {
    await point(0, 0);
    await point(95, 6);
    expect(await readGap(8)).toBeNull();
    clockAt(24 * 60);
    expect(await readGap(7)).toBeNull();
  });
});

describe("что включить на этом телефоне", () => {
  const ru = (r: string) => r;
  it.each([
    ["Redmi Xiaomi", /Автозапуск/, /Без ограничений/],
    ["POCO Xiaomi", /Автозапуск/, /Без ограничений/],
    ["realme realme", /Разрешить фоновую активность/, /Разрешить автозапуск/],
    ["vivo vivo", /Автозапуск/, /работу в фоне/],
    ["HONOR HONOR", /Запуск приложений/, /три переключателя/],
    ["samsung samsung", /Не ограничено/, /режиме сна/],
    ["Infinix INFINIX MOBILITY LIMITED", /Без ограничений/, /Управление автозапуском/],
    ["google Google", /Батарея/, /Без ограничений/],
  ])("%s", (phone, ...words) => {
    const steps = careSteps(ru, phone.toLowerCase()).join("\n");
    for (const word of words) expect(steps).toMatch(word);
  });

  it("на узбекском — без кириллицы", () => {
    for (const phone of ["xiaomi", "oppo", "vivo", "huawei", "samsung", "tecno", "apple", "nokia"]) {
      expect(careSteps((_ru, uz) => uz, phone).join(" ")).not.toMatch(/[а-яё]/i);
    }
  });
});

describe("карточка на странице «Геолокация»", () => {
  const real = Platform.OS;
  afterEach(() => { Object.assign(Platform, { OS: real }); });

  it("без повода свёрнута; раскрыл — шаги и кнопка в настройки", async () => {
    const open = jest.fn(async () => {});
    (Linking as unknown as { openSettings?: unknown }).openSettings = open;
    showScreen(<PhoneCare />);
    await settle();
    expect(screen.queryByText("Настройки программы")).toBeNull();
    fireEvent.click(screen.getByText("Чтобы слежение не обрывалось"));
    expect(screen.getByText(/Без ограничений/)).toBeTruthy();
    fireEvent.click(screen.getByText("Настройки программы"));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("обрывалось — раскрыта сама: когда и сколько проехал; «Готово» убирает насовсем", async () => {
    await point(0, 0);
    await point(95, 6);
    showScreen(<PhoneCare />);
    await settle();
    expect(screen.getByText("Слежение прерывалось")).toBeTruthy();
    expect(screen.getByText("с 10:00 до 11:35")).toBeTruthy();
    expect(screen.getByTestId("gap-words").textContent).toContain("уехали на 6 км");
    fireEvent.click(screen.getByTestId("gap-done"));
    expect(screen.queryByText("Слежение прерывалось")).toBeNull();
    await settle();
    expect(await readGap(7)).toBeNull();
  });

  it("включена экономия заряда — это первый шаг", async () => {
    (Battery.isLowPowerModeEnabledAsync as jest.Mock).mockResolvedValueOnce(true);
    showScreen(<PhoneCare />);
    expect(await screen.findByText("включена экономия заряда")).toBeTruthy();
    fireEvent.click(screen.getByText("Чтобы слежение не обрывалось"));
    expect(screen.getByText(/Выключите режим экономии/)).toBeTruthy();
  });

  it("iPhone сам программу не закрывает: без обрыва сказать нечего", async () => {
    Object.assign(Platform, { OS: "ios" });
    showScreen(<PhoneCare />);
    await settle();
    expect(screen.queryByTestId("phone-care")).toBeNull();
  });
});

describe("на главной", () => {
  it("нет обрыва — нет и строки; есть — ведёт туда, где его чинят", async () => {
    showScreen(<TrackGapNote />);
    expect(screen.queryByTestId("track-gap")).toBeNull();
    await point(0, 0);
    await point(95, 6);
    await settle();
    fireEvent.click(await screen.findByTestId("track-gap"));
    expect(mockRouter.push).toHaveBeenCalledWith("/(tabs)/gps");
  });
});
