/**
 * Отчёт мерчандайзера (app/merchandiser/visit).
 *
 * Было: фото грузилось прямо из-под камеры и без связи пропадало; отчёт уходил
 * только со связью, поэтому визит в подвале торгового центра весь день стоял
 * несделанным; неудачный снимок убрать было нельзя — крестик лежал под ним; без
 * связи экран не открывался вовсе. А «не смотрел» и «нет на полке» уходили одним
 * и тем же «нет», и пустой отчёт закрывал визит без вопроса.
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
jest.mock("expo-router", () => ({
  get router() { return mockRouter; },
  useRouter: () => mockRouter,
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({ planId: "31", shopId: "5", shopName: "Лавка у моста" }),
}));
jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  getProducts: jest.fn(), uploadFile: jest.fn(), submitVisitReport: jest.fn(), updatePlanStatus: jest.fn(),
}));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../lib/visit-ping", () => ({ sendVisitPing: jest.fn(async () => {}) }));
jest.mock("../lib/prepare-photo", () => ({ preparePhoto: jest.fn(async (uri: string) => ({ dataUrl: `data:${uri}` })) }));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));

import React from "react";
import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import VisitScreen from "../../app/merchandiser/visit";
import * as api from "../api";
import { preparePhoto } from "../lib/prepare-photo";
import { sendVisitPing } from "../lib/visit-ping";
import { useToastStore } from "../store/toast";
import { useVisitQueue } from "../store/visit-queue";
import { settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const apiMock = api as unknown as Record<string, jest.Mock>;
const picker = ImagePicker as unknown as Record<string, jest.Mock>;
const prepare = preparePhoto as jest.Mock;
const GOODS = [{ id: 7, name: "Сахар 1 кг" }, { id: 8, name: "Вода 1,5 л" }, { id: 9, name: "Чай зелёный" }].map(p => ({ ...p, basePrice: "9000.00" }));
const offline = () => new Error("Network Error");
const refusal = (text: string) => Object.assign(new Error(text), { serverRejected: true, forHumans: true });
const toast = () => useToastStore.getState().toast?.message ?? "";
const queued = () => useVisitQueue.getState().actions;
const sentReport = () => apiMock.submitVisitReport.mock.calls.at(-1)?.[0];

let shot = 0;
let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  signIn("merchandiser");
  useVisitQueue.setState({ actions: [], loaded: true, syncing: false });
  useToastStore.setState({ toast: null });
  apiMock.getProducts.mockReset().mockResolvedValue(GOODS);
  apiMock.uploadFile.mockReset().mockImplementation(async (data: string) => `https://s3/${data.split("/").pop()}`);
  apiMock.submitVisitReport.mockReset().mockResolvedValue({ success: true, reportId: 1 });
  prepare.mockReset().mockImplementation(async (uri: string) => ({ dataUrl: `data:${uri}` }));
  picker.launchCameraAsync.mockImplementation(async () => ({ canceled: false, assets: [{ uri: `file:///cache/shelf${++shot}.jpg` }] }));
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => alert.mockRestore());

/** Ответ на последнее системное окно. */
const choose = async (text: string) => {
  const buttons = alert.mock.calls.at(-1)?.[2] as { text: string; onPress?: () => void }[];
  await act(async () => { buttons.find(b => b.text === text)?.onPress?.(); });
};
const open = async () => {
  const view = showScreen(<VisitScreen />);
  await screen.findByText("Сахар 1 кг");
  await settle(5);
  return view;
};
const has = (goods: string) => fireEvent.click(screen.getByLabelText(`Есть: ${goods}`));
const hasNot = (goods: string) => fireEvent.click(screen.getByLabelText(`Нет: ${goods}`));
const photos = () => screen.queryAllByTestId("report-photo");
async function shoot() {
  const before = photos().length;
  fireEvent.click(screen.getByTestId("report-add-photo"));
  await choose("Камера");
  await waitFor(() => expect(photos()).toHaveLength(before + 1));
  return `file:///cache/shelf${shot}.jpg`;
}
async function finish(answerText = "Отправить") {
  fireEvent.click(screen.getByText("Завершить визит"));
  await choose(answerText);
  await settle();
}

describe("чек-лист", () => {
  it("уходит только проверенное: «есть» с ценой и акцией, «нет» без них, непроверенное — никак", async () => {
    await open();
    has("Сахар 1 кг");
    fireEvent.change(screen.getByPlaceholderText("Цена"), { target: { value: "12500" } });
    fireEvent.change(screen.getByPlaceholderText("Акция"), { target: { value: "2+1" } });
    // Нажал «Есть», набрал цену, а потом увидел, что это не тот товар.
    has("Вода 1,5 л");
    fireEvent.change(screen.getAllByPlaceholderText("Цена")[1], { target: { value: "4000" } });
    hasNot("Вода 1,5 л");
    // Повторное нажатие снимает выбор: снова «не проверено».
    hasNot("Чай зелёный");
    hasNot("Чай зелёный");
    expect(screen.getByText(/проверено 2\/3/)).toBeTruthy();

    await shoot();
    fireEvent.click(screen.getByText("Завершить визит"));
    expect(alert.mock.calls.at(-1)?.slice(0, 2)).toEqual(["Завершить визит?", "1 фото · есть 1 · нет 1 · не проверено 1"]);
    await choose("Отправить");
    await settle();
    expect(sentReport()).toMatchObject({ planId: 31, shopId: 5, recordedAt: expect.any(String) });
    expect(sentReport().checklist).toEqual([
      { productId: 7, productName: "Сахар 1 кг", present: true, price: "12500", promoNote: "2+1" },
      { productId: 8, productName: "Вода 1,5 л", present: false, price: undefined, promoNote: undefined },
    ]);
    expect(toast()).toBe("Отчёт отправлен!");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(sendVisitPing).toHaveBeenCalledTimes(1);
  });

  it("без фото — отдельный вопрос с дорогой к камере", async () => {
    await open();
    fireEvent.click(screen.getByText("Завершить визит"));
    expect(alert.mock.calls.at(-1)?.slice(0, 2)).toEqual(["Без фото визит не будет подтверждён", "0 фото · есть 0 · нет 0 · не проверено 3"]);
    expect(apiMock.submitVisitReport).not.toHaveBeenCalled();
    await choose("Сделать фото");
    await waitFor(() => expect(photos()).toHaveLength(1));
  });

  it("каталог не загрузился и копии нет — «не удалось», а не пустой чек-лист с «Завершить»", async () => {
    apiMock.getProducts.mockRejectedValue(offline());
    showScreen(<VisitScreen />);
    expect(await screen.findByText(/Не удалось загрузить каталог/)).toBeTruthy();
    expect(screen.queryByText("Завершить визит")).toBeNull();
  });
});

describe("снимки", () => {
  it("виден сразу, едет сам; неудачный можно убрать: крестик лежит на снимке", async () => {
    let arrive = (_url: string) => {};
    apiMock.uploadFile.mockImplementationOnce(() => new Promise(ok => { arrive = ok; }));
    await open();
    await shoot();
    expect(photos()[0].querySelector("img")).not.toBeNull();
    expect(screen.getByTestId("photo-loading")).toBeTruthy();
    await act(async () => { arrive("https://s3/a.jpg"); });
    expect(screen.queryByTestId("photo-loading")).toBeNull();

    const cross = screen.getByLabelText("Убрать снимок 1");
    expect(getComputedStyle(cross).position).toBe("absolute");
    fireEvent.click(cross);
    expect(photos()).toHaveLength(0);
    has("Сахар 1 кг");
    await finish("Отправить без фото");
    expect(sentReport().photos).toEqual([]);
  });

  it("второй ещё едет, а «Завершить» уже нажали — отчёт дождётся его; каждый снимок уходит один раз", async () => {
    await open();
    await shoot();
    await settle();
    let arrive = (_url: string) => {};
    apiMock.uploadFile.mockImplementationOnce(() => new Promise(ok => { arrive = ok; }));
    await shoot();
    await finish();
    expect(apiMock.submitVisitReport).not.toHaveBeenCalled();
    await act(async () => { arrive("https://s3/second.jpg"); });
    await settle();
    expect(sentReport().photos).toEqual([`https://s3/shelf${shot - 1}.jpg`, "https://s3/second.jpg"]);
    expect(apiMock.uploadFile).toHaveBeenCalledTimes(2);
  });

  it("файл не читается — снимок убран, и сказано переснять", async () => {
    prepare.mockRejectedValueOnce(new Error("file not found"));
    await open();
    fireEvent.click(screen.getByTestId("report-add-photo"));
    await choose("Камера");
    await waitFor(() => expect(toast()).toBe("Снимок не открылся — сделайте ещё раз"));
    expect(photos()).toHaveLength(0);
  });

  it("больше двадцати сервер не примет: из галереи — сколько ещё войдёт, дальше кнопки нет", async () => {
    picker.launchImageLibraryAsync.mockImplementation(async () => ({ canceled: false, assets: Array.from({ length: 19 }, (_, i) => ({ uri: `file:///gallery/${i}.jpg` })) }));
    await open();
    await shoot();
    fireEvent.click(screen.getByTestId("report-add-photo"));
    await choose("Галерея");
    await waitFor(() => expect(photos()).toHaveLength(20));
    expect(picker.launchImageLibraryAsync.mock.calls[0][0]).toMatchObject({ allowsMultipleSelection: true, selectionLimit: 19 });
    expect(screen.queryByTestId("report-add-photo")).toBeNull();
    expect(screen.getByText("Больше 20 снимков в один отчёт не войдёт")).toBeTruthy();
  });
});

describe("без связи", () => {
  it("открывается по каталогу, загруженному утром; отчёт ложится на телефон и уходит со снимками, когда связь вернулась", async () => {
    (await open()).unmount();
    apiMock.getProducts.mockRejectedValue(offline());
    apiMock.uploadFile.mockRejectedValue(offline());
    await open();
    expect(await screen.findByTestId("stale-note")).toBeTruthy();
    const file = await shoot();
    has("Сахар 1 кг");
    await finish();
    expect(toast()).toBe("Нет связи — отчёт сохранён на телефоне и уйдёт сам");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(queued()).toMatchObject([{ planId: 31, shopName: "Лавка у моста", report: { shopId: 5, photos: [{ uri: file }] } }]);
    const at = queued()[0].createdAt;

    apiMock.uploadFile.mockResolvedValue("https://s3/shelf.jpg");
    await useVisitQueue.getState().sync();
    expect(sentReport()).toMatchObject({ planId: 31, photos: ["https://s3/shelf.jpg"], recordedAt: at });
    expect(queued()).toEqual([]);
  });

  it("открыли визит, чей отчёт ещё ждёт, — в форме то, что уже сделано, а не пусто", async () => {
    apiMock.submitVisitReport.mockRejectedValue(offline());
    const first = await open();
    await shoot();
    has("Сахар 1 кг");
    await finish();
    first.unmount();

    await open();
    await waitFor(() => expect(photos()).toHaveLength(1));
    expect(screen.getByText(/проверено 1\/3/)).toBeTruthy();
    hasNot("Вода 1,5 л");
    apiMock.submitVisitReport.mockResolvedValue({ success: true, reportId: 1 });
    await finish();
    expect(sentReport().photos).toHaveLength(1);
    expect(sentReport().checklist).toHaveLength(2);
    // Дополненный заменил прежний: второго отчёта по тому же визиту не будет.
    expect(queued()).toEqual([]);
  });
});

describe("набранное не теряется", () => {
  it("сервер отказал — причина его словами, всё на экране, снимок не стёрт, черновик снова на месте", async () => {
    apiMock.submitVisitReport.mockRejectedValue(refusal("Этот план назначен другому сотруднику"));
    await open();
    await shoot();
    has("Сахар 1 кг");
    await finish();
    expect(toast()).toBe("Отчёт не принят: Этот план назначен другому сотруднику");
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(sendVisitPing).not.toHaveBeenCalled();
    expect(photos()).toHaveLength(1);
    expect(screen.getByText(/проверено 1\/3/)).toBeTruthy();
    expect(queued()).toEqual([]);
    await waitFor(async () => expect(await AsyncStorage.getItem("visit_draft_1_31")).not.toBeNull());
  });

  it("вышел сразу после последней отметки — она в черновике; «Продолжить» возвращает всё, «Начать заново» стирает", async () => {
    const first = await open();
    await shoot();
    await settle();
    has("Сахар 1 кг");
    hasNot("Вода 1,5 л");
    first.unmount();
    await waitFor(async () => expect(await AsyncStorage.getItem("visit_draft_1_31")).not.toBeNull());
    expect(toast()).toMatch(/^Отчёт не отправлен — сохранён черновиком/);

    const second = await open();
    expect(alert.mock.calls.at(-1)?.slice(0, 2)).toEqual(["Продолжить черновик?", "Отчёт по этому визиту начат, но не отправлен: 1 фото, отмечено 2 товара."]);
    await choose("Продолжить");
    expect(photos()).toHaveLength(1);
    expect(screen.getByText(/проверено 2\/3/)).toBeTruthy();
    second.unmount();
    await settle();

    await open();
    await choose("Начать заново");
    expect(photos()).toHaveLength(0);
    await waitFor(async () => expect(await AsyncStorage.getItem("visit_draft_1_31")).toBeNull());
  });

  it("черновик прежней версии (снимки ссылками, чек-лист списком) открывается", async () => {
    await AsyncStorage.setItem("visit_draft_1_31", JSON.stringify({
      photos: ["https://s3/old.jpg"], competitorNotes: "У соседей скидка", savedAt: Date.now(),
      checklist: [{ productId: 8, productName: "Вода 1,5 л", present: true, price: "4000" }],
    }));
    await open();
    await choose("Продолжить");
    expect(photos()).toHaveLength(1);
    expect(screen.getByDisplayValue("4000")).toBeTruthy();
    expect(screen.getByDisplayValue("У соседей скидка")).toBeTruthy();
    await finish();
    expect(sentReport()).toMatchObject({ photos: ["https://s3/old.jpg"], competitorNotes: "У соседей скидка" });
    expect(apiMock.uploadFile).not.toHaveBeenCalled();
  });

  it("место кончилось и связи нет — окно «НЕ сохранён», форма цела", async () => {
    await open();
    await shoot();
    const setItem = AsyncStorage.setItem;
    AsyncStorage.setItem = jest.fn(async () => { throw new Error("SQLITE_FULL"); });
    try {
      apiMock.submitVisitReport.mockRejectedValue(offline());
      await finish();
      expect(alert.mock.calls.at(-1)?.[0]).toBe("Отчёт НЕ сохранён");
      expect(photos()).toHaveLength(1);
      expect(mockRouter.back).not.toHaveBeenCalled();
    } finally { AsyncStorage.setItem = setItem; }
  });
});
