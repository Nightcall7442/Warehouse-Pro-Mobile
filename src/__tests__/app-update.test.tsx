/**
 * Новая версия приезжает сама: когда спрашивают, что говорят и чего не делают.
 *
 * Нарочные поломки: качать, не спросив, — падает «новой нет»; без связи ждать
 * час или не ждать вовсе — «в подвале»; забыть про часы, переведённые назад, —
 * «часы»; показать строку сразу, как скачалось, — «под пальцем»; перезапустить
 * самим — «само не включается»; верить одному «скачана» — «упавшую при запуске»;
 * убрать вопрос из корня приложения — «корень приложения».
 */
const mockFocus: { back: () => void } = { back: () => {} };
jest.mock("expo-router", () => ({
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = require("react");
    mockFocus.back = cb;
    useEffect(() => { cb(); }, [cb]);
  },
}));
jest.mock("expo-haptics", () => ({ impactAsync: jest.fn(), selectionAsync: jest.fn(), notificationAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));

import { readFileSync } from "fs";
import { join } from "path";
import React from "react";
import { AppState } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react";
import * as Updates from "expo-updates";
import { UpdateReady } from "../components/home/UpdateReady";
import { VersionRow } from "../components/profile/VersionRow";
import { useLangStore } from "../i18n";
import { useThemeStore } from "../store/theme";
import { useToastStore } from "../store/toast";
import { DarkColors, LightColors } from "../theme";

type Mocks = Record<string, jest.Mock>;
const MIN = 60_000;
const found = { isAvailable: true, isRollBackToEmbedded: false };
const none = { isAvailable: false, isRollBackToEmbedded: false };

/** Приложение только что запустили: своё «когда спрашивали» и свои ответы. */
function launch() {
  let lib!: typeof import("../lib/app-update");
  let up!: Mocks;
  jest.isolateModules(() => {
    up = require("expo-updates");
    lib = require("../lib/app-update");
  });
  up.checkForUpdateAsync.mockReset().mockResolvedValue(none);
  up.fetchUpdateAsync.mockReset().mockResolvedValue({ isNew: true, isRollBackToEmbedded: false });
  return { ...lib, up };
}

describe("спросить", () => {
  it("вышла — скачали; новой нет — не качаем; нет связи — так и сказано", async () => {
    const { lookForUpdate, up } = launch();
    expect(await lookForUpdate()).toBe("latest");
    expect(up.fetchUpdateAsync).not.toHaveBeenCalled();
    up.checkForUpdateAsync.mockResolvedValue(found);
    expect(await lookForUpdate()).toBe("new");
    up.fetchUpdateAsync.mockRejectedValue(new Error("Failed to download new update"));
    expect(await lookForUpdate()).toBe("offline");
    up.checkForUpdateAsync.mockRejectedValue(new Error("Failed to check for update"));
    expect(await lookForUpdate()).toBe("offline");
  });

  it("неудачное обновление отозвали — это тоже новость", async () => {
    const { lookForUpdate, up } = launch();
    up.checkForUpdateAsync.mockResolvedValue({ isAvailable: false, isRollBackToEmbedded: true });
    up.fetchUpdateAsync.mockResolvedValue({ isNew: false, isRollBackToEmbedded: true });
    expect(await lookForUpdate()).toBe("new");
  });

  it("нажали, пока уже спрашиваем, — второй раз сервер не спрошен", async () => {
    const { lookForUpdate, up } = launch();
    up.checkForUpdateAsync.mockResolvedValue(found);
    expect(await Promise.all([lookForUpdate(), lookForUpdate()])).toEqual(["new", "new"]);
    expect(up.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    expect(up.fetchUpdateAsync).toHaveBeenCalledTimes(1);
  });
});

describe("вернулись в приложение", () => {
  let now = 0;
  beforeEach(() => { now = 1_800_000_000_000; jest.spyOn(Date, "now").mockImplementation(() => now); });
  afterEach(() => { (Date.now as unknown as jest.SpyInstance).mockRestore(); });
  const later = async (ms: number, lookIfDue: () => void) => { now += ms; lookIfDue(); await act(async () => {}); };

  it("сразу после запуска молчим: спросила сама библиотека; потом — не чаще раза в час", async () => {
    const { lookIfDue, up } = launch();
    const asked = () => up.checkForUpdateAsync.mock.calls.length;
    await later(MIN, lookIfDue);
    expect(asked()).toBe(0);
    await later(5 * MIN, lookIfDue);
    expect(asked()).toBe(1);
    await later(59 * MIN, lookIfDue);
    expect(asked()).toBe(1);
    await later(2 * MIN, lookIfDue);
    expect(asked()).toBe(2);
  });

  it("корень приложения спрашивает при каждом возвращении", () => {
    const layout = readFileSync(join(__dirname, "..", "..", "app", "_layout.tsx"), "utf8");
    expect(layout).toMatch(/AppState\.addEventListener\("change", \([^)]*\) => \{[^}]*if \(status === "active"\) lookIfDue\(\);/);
  });

  it("в подвале не ответили — спросим через пять минут: не через час и не при каждом возвращении", async () => {
    const { lookIfDue, up } = launch();
    up.checkForUpdateAsync.mockRejectedValueOnce(new Error("Failed to check for update"));
    await later(6 * MIN, lookIfDue);
    await later(MIN, lookIfDue);
    expect(up.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    await later(4 * MIN, lookIfDue);
    expect(up.checkForUpdateAsync).toHaveBeenCalledTimes(2);
  });

  it("часы спешили на сутки, и их поправили, — спросим сразу, а не через сутки", async () => {
    const { lookIfDue, up } = launch();
    await later(6 * MIN, lookIfDue);
    await later(-24 * 60 * MIN, lookIfDue);
    expect(up.checkForUpdateAsync).toHaveBeenCalledTimes(2);
    await later(59 * MIN, lookIfDue);
    expect(up.checkForUpdateAsync).toHaveBeenCalledTimes(2);
  });
});

describe("на экране", () => {
  const up = Updates as unknown as Mocks;
  const downloaded = (version?: string) => ({ isUpdateAvailable: true, isUpdatePending: true, downloadedUpdate: { manifest: { extra: { expoClient: version ? { version } : {} } } } });
  const toast = () => useToastStore.getState().toast?.message;
  let toFront: (state: string) => void = () => {};

  beforeEach(() => {
    jest.clearAllMocks();
    up.useUpdates.mockReturnValue({ isUpdateAvailable: false, isUpdatePending: false });
    useLangStore.setState({ lang: "ru" });
    useToastStore.setState({ toast: null });
    useThemeStore.setState({ isDark: false });
    jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, fn: (s: string) => void) => { toFront = fn; return { remove: () => {} }; }) as never);
  });

  it("главная: строка не встаёт под пальцем, а ждёт, пока на неё придут", () => {
    const { rerender } = render(<UpdateReady />);
    up.useUpdates.mockReturnValue(downloaded("1.1.5"));
    rerender(<UpdateReady />);
    expect(screen.queryByTestId("update-ready")).toBeNull();
    act(() => toFront("background"));
    expect(screen.queryByTestId("update-ready")).toBeNull();
    act(() => toFront("active"));
    expect(screen.getByTestId("update-ready").textContent).toContain("Вышла версия 1.1.5");
  });

  it("главная: пришли с другой вкладки — строка тоже на месте, на втором языке — своя", () => {
    useLangStore.setState({ lang: "uz" });
    const { rerender } = render(<UpdateReady />);
    up.useUpdates.mockReturnValue(downloaded());
    rerender(<UpdateReady />);
    act(() => mockFocus.back());
    expect(screen.getByTestId("update-ready").textContent).toContain("Yangi versiya chiqdi");
  });

  it("само не включается — только нажатием, и ожидание под цвет темы, а не белым", async () => {
    up.useUpdates.mockReturnValue(downloaded("1.1.5"));
    useThemeStore.setState({ isDark: true });
    render(<UpdateReady />);
    act(() => toFront("active"));
    expect(up.reloadAsync).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("update-ready"));
    const [{ reloadScreenOptions: cover }] = up.reloadAsync.mock.calls[0];
    expect(cover.backgroundColor).toBe(DarkColors.bg.primary);
    expect(cover.backgroundColor).not.toBe(LightColors.bg.primary);
  });

  it("нажали — «Включаем…», второе нажатие лишнее; не вышло — сказано, и нажать можно снова", async () => {
    up.useUpdates.mockReturnValue(downloaded("1.1.5"));
    render(<UpdateReady />);
    act(() => toFront("active"));
    const row = () => screen.getByTestId("update-ready");
    let fail: (e: Error) => void = () => {};
    up.reloadAsync.mockReturnValueOnce(new Promise((_, no) => { fail = no; }));
    fireEvent.click(row());
    expect(row().textContent).toContain("Включаем…");
    fireEvent.click(row());
    expect(up.reloadAsync).toHaveBeenCalledTimes(1);
    await act(async () => { fail(new Error("ERR_UPDATES_RELOAD")); });
    expect(toast()).toMatch(/Закройте приложение совсем/);
    expect(row().textContent).toContain("Нажмите, чтобы включить");
    fireEvent.click(row());
    expect(up.reloadAsync).toHaveBeenCalledTimes(2);
  });

  it("упавшую при запуске версию не предлагают: телефон её больше не включит", async () => {
    up.useUpdates.mockReturnValue(downloaded("1.1.5"));
    const { rerender } = render(<UpdateReady />);
    // Скачанная переспрошена сама; библиотека помнит, что она упала, и новой её не считает.
    expect(up.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    await act(async () => {});
    up.useUpdates.mockReturnValue({ ...downloaded("1.1.5"), isUpdateAvailable: false });
    rerender(<><UpdateReady /><VersionRow /></>);
    act(() => toFront("active"));
    expect(screen.queryByTestId("update-ready")).toBeNull();
    expect(screen.getByTestId("profile-version-row").textContent).toContain("Проверить, нет ли новой");
  });

  it("профиль: нажали на версию — ответ словами, повторное нажатие не спрашивает второй раз", async () => {
    render(<VersionRow />);
    let answer: (v: object) => void = () => {};
    up.checkForUpdateAsync.mockReturnValueOnce(new Promise(r => { answer = r; }));
    const row = () => screen.getByTestId("profile-version-row");
    fireEvent.click(row());
    expect(row().textContent).toContain("Проверяем…");
    fireEvent.click(row());
    await act(async () => { answer(none); });
    expect(up.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    expect(toast()).toBe("У вас последняя версия");
    up.checkForUpdateAsync.mockRejectedValueOnce(new Error("Failed to check for update"));
    await act(async () => { fireEvent.click(row()); });
    expect(toast()).toBe("Не удалось проверить. Попробуйте позже");
    expect(up.reloadAsync).not.toHaveBeenCalled();
  });

  it("профиль: новая скачана — строка говорит какая, и нажатие её включает", async () => {
    up.useUpdates.mockReturnValue(downloaded("1.1.5"));
    render(<VersionRow />);
    await act(async () => {});
    const row = () => screen.getByTestId("profile-version-row");
    expect(row().textContent).toContain("Вышла версия 1.1.5. Нажмите, чтобы включить");
    up.checkForUpdateAsync.mockClear();
    fireEvent.click(row());
    expect(up.reloadAsync).toHaveBeenCalledTimes(1);
    expect(up.checkForUpdateAsync).not.toHaveBeenCalled();
    expect(row().textContent).toContain("Включаем…");
  });
});
