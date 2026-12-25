/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Карточка магазина и анкета нового — на настоящих экранах.
 *
 * Было: агент не видел карандаша, оператор — самой карточки (у неё своя ручка,
 * закрытая для него); место магазина бралось с любой точностью и называлось
 * «обновлённым» до сохранения; без связи карточка не открывалась вовсе, а
 * сорвавшееся обновление прятало загруженное; «Без территории» писало
 * «Сохранено», ничего не меняя; фото грузилось молча.
 *
 * Нарочные поломки: слать все поля, а не изменённые, — падает «только
 * изменённое»; брать место с любой точностью — «±350 м»; грузить фото, не
 * показав, — «виден сразу»; не спрашивать на системную «назад» — «уход»;
 * сравнивать набранное с живой карточкой, а не с той, что открыли, — «офис
 * поправил».
 */
const mockRoute: Record<string, string> = {};
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
const mockGuard: { dirty: boolean; leave: (() => void) | null; went: jest.Mock; options: jest.Mock } = { dirty: false, leave: null, went: jest.fn(), options: jest.fn() };
jest.mock("expo-router", () => ({ get router() { return mockRouter; }, useRouter: () => mockRouter, useLocalSearchParams: () => mockRoute, useFocusEffect: (cb: () => void) => { const { useEffect } = require("react"); useEffect(() => cb(), [cb]); } }));
jest.mock("expo-router/react-navigation", () => ({
  useNavigation: () => ({ dispatch: mockGuard.went, setOptions: mockGuard.options }),
  usePreventRemove: (dirty: boolean, ask: (e: any) => void) => { mockGuard.dirty = dirty; mockGuard.leave = () => ask({ data: { action: "back" } }); },
}));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => {}), selectionAsync: jest.fn(async () => {}), notificationAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: {}, NotificationFeedbackType: {}, performAndroidHapticsAsync: jest.fn(async () => {}), AndroidHaptics: {},
}));
jest.mock("../lib/prepare-photo", () => ({ preparePhoto: jest.fn(async (uri: string) => ({ dataUrl: `data:${uri}` })) }));
jest.mock("../api", () => ({
  API_BASE: "https://test.local", getShop: jest.fn(), updateShop: jest.fn(), uploadShopPhoto: jest.fn(), uploadFile: jest.fn(), createShop: jest.fn(),
  getTerritories: jest.fn(), getShopLight: jest.fn(async () => null), getShopLights: jest.fn(async () => []),
  getMyOrders: jest.fn(async () => []), getCompanyOrders: jest.fn(async () => ({ data: [], total: 0 })), getMyDebts: jest.fn(async () => []), getPlans: jest.fn(async () => []),
}));

import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, BackHandler, Linking, Platform } from "react-native";
import * as Location from "expo-location";
import * as Picker from "expo-image-picker";
import ShopScreen from "../../app/shop/[id]";
import NewShopScreen from "../../app/shop/new";
import { answer, settle, signIn } from "../__mocks__/screen-doubles";
import { keyboardAway, tapField, typingIn, watchKeyboard } from "../__mocks__/typing-double";
import { useLangStore } from "../i18n";
import { saveOfflineCopy } from "../lib/offline-copy";
import { useToastStore } from "../store/toast";
import { useShopQueue } from "../store/shop-queue";

const api = require("../api") as Record<"getShop" | "updateShop" | "uploadShopPhoto" | "uploadFile" | "createShop" | "getTerritories", jest.Mock>;
const here = Location.getCurrentPositionAsync as jest.Mock, near = Location.getForegroundPermissionsAsync as jest.Mock, last = Location.getLastKnownPositionAsync as jest.Mock;
const camera = Picker.launchCameraAsync as jest.Mock;
const SHOP = { id: 5, name: "Хумо", ownerName: "Азиз", phone: "+998915551000", city: "Ургенч", district: "", address: "Мира, 4", debt: "0", status: "active", notes: "", territoryId: 2, gpsLat: null, gpsLng: null };
const noNet = () => Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
let client: QueryClient;
let alert: jest.SpyInstance;
const show = (node: React.ReactElement) => render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
const toast = () => useToastStore.getState().toast?.message ?? "";
const edit = async () => fireEvent.click(await screen.findByTestId("shop-edit"));
/** Имя крупно на странице; в верхней полосе оно повторяется только после прокрутки. */
const opened = (name = "Хумо") => screen.findByRole("heading", { name });
/** Правка закрыта, на экране карточка. */
const closed = () => waitFor(() => expect(screen.queryByTestId("shop-editing")).toBeNull());
const arrow = () => fireEvent.click(screen.getAllByLabelText("Назад").at(-1)!);
const territory = async (name: string) => { fireEvent.click(await screen.findByTestId("shop-territory")); fireEvent.click(screen.getByRole("radio", { name })); await settle(400); };
const type = (id: string, value: string) => fireEvent.change(screen.getByTestId(`shop-${id}`), { target: { value } });
const at = (accuracy: number, over = {}) => here.mockResolvedValue({ coords: { latitude: 41.5506, longitude: 60.6317, accuracy }, timestamp: Date.now(), ...over });
const takePoint = async () => { fireEvent.click(screen.getByTestId("shop-point")); await settle(); };
const hint = () => screen.getByTestId("shop-point-hint").textContent ?? "";
/** «Сделать фото» нажато, камера отдала кадр. Файл у каждой проверки свой: доехавший снимок второй раз не едет. */
const shoot = (open: () => void, uri = "file:///cache/a.jpg") => {
  camera.mockResolvedValueOnce({ canceled: false, assets: [{ uri }] });
  alert.mockImplementationOnce((_t: string, _m: string, buttons: any[]) => { buttons[0].onPress(); });
  open();
};

beforeEach(async () => {
  await AsyncStorage.clear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  useLangStore.setState({ lang: "ru" });
  useToastStore.setState({ toast: null } as never);
  useShopQueue.setState({ shops: [], loaded: true, syncing: false });
  signIn("agent", { id: 7 });
  mockRoute.id = "5";
  Object.assign(mockGuard, { dirty: false, leave: null });
  jest.clearAllMocks();
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  near.mockResolvedValue({ status: "granted" });
  last.mockResolvedValue(null);
  at(12);
  (Picker.requestCameraPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });
  api.getShop.mockReset().mockResolvedValue(SHOP);
  api.updateShop.mockReset().mockResolvedValue(undefined);
  api.uploadFile.mockReset().mockResolvedValue("https://s3/a.jpg");
  api.uploadShopPhoto.mockReset().mockResolvedValue(undefined);
  api.createShop.mockReset().mockResolvedValue({ id: 9 });
  api.getTerritories.mockReset().mockResolvedValue([{ id: 2, name: "Центр" }, { id: 3, name: "Север" }]);
});
afterEach(() => { alert.mockRestore(); client.clear(); });

describe("кто и что правит", () => {
  it("агент правит карточку: уходит только изменённое, без пробелов по краям", async () => {
    show(<ShopScreen />);
    await edit();
    type("phone", " +998901112233 ");
    type("notes", "Вход со двора");
    fireEvent.click(screen.getByText("Сохранить"));
    await waitFor(() => expect(api.updateShop).toHaveBeenCalledWith(5, { phone: "+998901112233", notes: "Вход со двора" }));
    await waitFor(() => expect(toast()).toBe("Сохранено"));
  });

  it("ничего не изменил — «Сохранить» просто закрывает правку, без запроса", async () => {
    show(<ShopScreen />);
    await edit();
    fireEvent.click(screen.getByText("Сохранить"));
    await closed();
    expect(api.updateShop).not.toHaveBeenCalled();
  });

  it("офис поправил другое поле, пока форма открыта, — своим сохранением его не затираем", async () => {
    show(<ShopScreen />);
    await edit();
    type("phone", "+998901112233");
    // Пришла свежая карточка: офис сменил адрес и владельца.
    await act(async () => { client.setQueryData(["shop", "5"], { ...SHOP, address: "Навои, 9", ownerName: "Бахтиёр" }); });
    expect((screen.getByTestId("shop-address") as HTMLInputElement).value).toBe("Мира, 4");
    fireEvent.click(screen.getByText("Сохранить"));
    await waitFor(() => expect(api.updateShop).toHaveBeenCalledWith(5, { phone: "+998901112233" }));
  });

  it("сохранённое видно на карточке сразу, не дожидаясь ответа на перечитывание", async () => {
    show(<ShopScreen />);
    await edit();
    type("name", "Хумо Плюс");
    api.getShop.mockReturnValue(new Promise(() => {}));
    fireEvent.click(screen.getByText("Сохранить"));
    await closed();
    expect(await opened("Хумо Плюс")).toBeTruthy();
  });

  it("агент: чужую территорию и записанное место не двигает — сказано, кто может", async () => {
    api.getShop.mockResolvedValue({ ...SHOP, gpsLat: "41.5", gpsLng: "60.6" });
    show(<ShopScreen />);
    await edit();
    expect(await screen.findByLabelText("Территория: Центр")).toBeTruthy();
    fireEvent.click(screen.getByTestId("shop-territory"));
    expect(screen.queryByText("Север")).toBeNull();
    expect(screen.getByText(/другую территорию может офис/)).toBeTruthy();
    expect(hint()).toMatch(/может офис/);
    await takePoint();
    expect(here).not.toHaveBeenCalled();
  });

  it("офис вынимает магазин из территории — сервер получает null, а не «ничего»", async () => {
    signIn("operator");
    show(<ShopScreen />);
    await edit();
    await territory("Без территории");
    fireEvent.click(screen.getByText("Сохранить"));
    await waitFor(() => expect(api.updateShop).toHaveBeenCalledWith(5, { territoryId: null }));
  });

  it("отказ сервера — словами, правка на месте; пустое название не уходит", async () => {
    api.updateShop.mockRejectedValue(Object.assign(new Error("Перенести магазин может офис"), { forHumans: true, serverRejected: true }));
    show(<ShopScreen />);
    await edit();
    type("name", "  ");
    fireEvent.click(screen.getByText("Сохранить"));
    expect(toast()).toBe("Введите название");
    expect(api.updateShop).not.toHaveBeenCalled();
    type("name", "Хумо 2");
    fireEvent.click(screen.getByText("Сохранить"));
    await waitFor(() => expect(toast()).toBe("Перенести магазин может офис"));
    expect((screen.getByTestId("shop-name") as HTMLInputElement).value).toBe("Хумо 2");
  });

  it("длиннее, чем держит справочник, не набрать", async () => {
    show(<ShopScreen />);
    await edit();
    expect(["name", "phone", "city", "address"].map(k => screen.getByTestId(`shop-${k}`).getAttribute("maxlength"))).toEqual(["255", "20", "100", "500"]);
  });
});

describe("место магазина", () => {
  it("взято с точностью и уходит вместе с карточкой, а не раньше", async () => {
    show(<ShopScreen />);
    await edit();
    await takePoint();
    expect(screen.getByText("Место найдено, точность ±12 м")).toBeTruthy();
    expect(hint()).toBe("Сохранится вместе с карточкой");
    expect(api.updateShop).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Сохранить"));
    await waitFor(() => expect(api.updateShop).toHaveBeenCalledWith(5, { gpsLat: "41.55060000", gpsLng: "60.63170000" }));
  });

  it("±350 м — не берём и говорим почему; удачная точка от второй попытки не портится", async () => {
    show(<NewShopScreen />);
    at(350);
    await takePoint();
    expect(hint()).toMatch(/±350 м/);
    expect(screen.getByText("Определить местоположение")).toBeTruthy();
    at(9);
    await takePoint();
    at(900);
    await takePoint();
    expect(screen.getByText("Место найдено, точность ±9 м")).toBeTruthy();
    expect(hint()).toMatch(/±900 м/);
  });

  it("место трёхминутной давности — другой магазин, не подставляется", async () => {
    here.mockRejectedValue(new Error("GPS timeout"));
    last.mockResolvedValue({ coords: { latitude: 41, longitude: 60, accuracy: 20 }, timestamp: Date.now() - 120_000 });
    show(<NewShopScreen />);
    await takePoint();
    expect(hint()).toMatch(/Место не нашлось/);
    expect(hint()).not.toMatch(/[A-Za-z]{4}/);
  });

  it("не разрешено — отсюда же в настройки; подменённое место не берём", async () => {
    near.mockResolvedValue({ status: "denied" });
    (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({ status: "denied" });
    const open = jest.fn(async () => {});
    (Linking as unknown as { openSettings: () => Promise<void> }).openSettings = open;
    show(<NewShopScreen />);
    await takePoint();
    fireEvent.click(screen.getByText("Открыть настройки"));
    expect(open).toHaveBeenCalled();
    near.mockResolvedValue({ status: "granted" });
    at(5, { mocked: true });
    await takePoint();
    expect(hint()).toMatch(/подменяет место/);
    expect(screen.queryByText(/Место найдено/)).toBeNull();
  });
});

describe("без связи", () => {
  it("карточка открывается по списку, из которого в неё пришли, — с пометкой", async () => {
    client.setQueryData(["shops"], [SHOP]);
    api.getShop.mockRejectedValue(noNet());
    show(<ShopScreen />);
    expect(screen.getByRole("heading", { name: "Хумо" })).toBeTruthy();
    expect(await screen.findByTestId("stale-note")).toBeTruthy();
    // Править нечего: заметок и территории в списке нет, и правка стёрла бы их.
    expect(screen.queryByTestId("shop-edit")).toBeNull();
  });

  it("приложение только что открыли — карточка из копии на телефоне", async () => {
    await saveOfflineCopy("shops", 7, [SHOP]);
    api.getShop.mockRejectedValue(noNet());
    show(<ShopScreen />);
    expect(await screen.findByText("Мира, 4, Ургенч")).toBeTruthy();
    expect(await screen.findByTestId("stale-note")).toBeTruthy();
  });

  it("сорвалось обновление — загруженное остаётся", async () => {
    show(<ShopScreen />);
    await opened();
    api.getShop.mockRejectedValue(noNet());
    await act(async () => { await client.refetchQueries({ queryKey: ["shop"] }); });
    expect(await screen.findByTestId("stale-note")).toBeTruthy();
    expect(screen.getByText("Мира, 4, Ургенч")).toBeTruthy();
  });

  it("показать нечего — причина и «Повторить»", async () => {
    api.getShop.mockRejectedValueOnce(noNet());
    show(<ShopScreen />);
    fireEvent.click(await screen.findByText("Повторить"));
    expect(await opened()).toBeTruthy();
  });

  it("магазина больше нет — так и сказано, и есть выход", async () => {
    api.getShop.mockResolvedValue(null);
    show(<ShopScreen />);
    expect(await screen.findByText("Магазин не найден")).toBeTruthy();
    fireEvent.click(screen.getByText("Назад"));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});

describe("фото", () => {
  it("не загрузилось — окно с причиной, «Повторить» шлёт тот же снимок", async () => {
    api.uploadFile.mockRejectedValueOnce(noNet());
    show(<ShopScreen />);
    await opened();
    shoot(() => fireEvent.click(screen.getByTestId("shop-photo")));
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(2));
    const [title, , buttons] = alert.mock.calls[1];
    expect(title).toBe("Фото не загрузилось");
    act(() => { buttons[1].onPress(); });
    await waitFor(() => expect(api.uploadShopPhoto).toHaveBeenCalledWith(5, "https://s3/a.jpg"));
    expect(api.uploadFile.mock.calls.map(c => c[0])).toEqual(["data:file:///cache/a.jpg", "data:file:///cache/a.jpg"]);
  });

  it("новый магазин: снимок виден сразу, «Создать» дожидается его загрузки", async () => {
    let loaded!: (url: string) => void;
    api.uploadFile.mockReturnValueOnce(new Promise(r => { loaded = r; }));
    show(<NewShopScreen />);
    shoot(() => fireEvent.click(screen.getByText("Добавить фото")), "file:///cache/new.jpg");
    expect(await screen.findByTestId("photo-loading")).toBeTruthy();
    type("name", "Лавка");
    fireEvent.click(screen.getByText("Создать магазин"));
    await settle();
    expect(api.createShop).not.toHaveBeenCalled();
    await act(async () => { loaded("https://s3/new.jpg"); });
    await waitFor(() => expect(api.createShop.mock.calls[0]?.[0]).toMatchObject({ name: "Лавка", photoUrl: "https://s3/new.jpg" }));
    expect(api.uploadFile).toHaveBeenCalledTimes(1);
  });

  it("новый магазин: сервер снимок отверг — сказано, магазин создаётся без него", async () => {
    api.uploadFile.mockRejectedValueOnce(Object.assign(new Error("Файл слишком большой"), { forHumans: true, serverRejected: true, trpcMessage: "Файл слишком большой" }));
    show(<NewShopScreen />);
    shoot(() => fireEvent.click(screen.getByText("Добавить фото")), "file:///cache/heavy.jpg");
    await waitFor(() => expect(toast()).toBe("Файл слишком большой"));
    expect(screen.getByText("Добавить фото")).toBeTruthy();
    type("name", "Лавка");
    fireEvent.click(screen.getByText("Создать магазин"));
    await waitFor(() => expect(api.createShop).toHaveBeenCalled());
    expect(api.createShop.mock.calls[0][0].photoUrl).toBeUndefined();
  });
});

describe("уход с формы", () => {
  it("набранное не пропадает и от системной «назад»; пустую закрываем молча", async () => {
    show(<NewShopScreen />);
    expect(mockGuard.dirty).toBe(false);
    type("name", "Лавка");
    expect(mockGuard.dirty).toBe(true);
    act(() => mockGuard.leave?.());
    expect(mockGuard.went).not.toHaveBeenCalled();
    expect(answer(alert, true)).toBe("Выйти без сохранения?");
    expect(mockGuard.went).toHaveBeenCalledWith("back");
  });

  it("создан — уходим без вопроса", async () => {
    show(<NewShopScreen />);
    type("name", "Лавка");
    fireEvent.click(screen.getByText("Создать магазин"));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    act(() => mockGuard.leave?.());
    expect(alert).not.toHaveBeenCalled();
    expect(mockGuard.went).toHaveBeenCalledWith("back");
  });

  it("правка карточки: стрелка с изменениями спрашивает, и забывает и место, и территорию", async () => {
    signIn("ceo");
    show(<ShopScreen />);
    await edit();
    await territory("Север");
    expect(screen.getByLabelText("Территория: Север")).toBeTruthy();
    await takePoint();
    arrow();
    expect(answer(alert, true)).toBe("Отменить правку?");
    await closed();
    await edit();
    expect(await screen.findByLabelText("Территория: Центр")).toBeTruthy();
    expect(screen.queryByText(/Место найдено/)).toBeNull();
    arrow();
    await closed();
    expect(alert).toHaveBeenCalledTimes(1);
  });

  it("«назад» телефона в правке возвращает на карточку, а не закрывает её; смахнуть карточку тоже нельзя", async () => {
    const os = Platform.OS;
    const listeners: (() => boolean)[] = [];
    const heard = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_e, fn) => {
      listeners.push(fn as () => boolean);
      return { remove: () => { listeners.splice(listeners.indexOf(fn as () => boolean), 1); } };
    });
    Platform.OS = "android";
    try {
      show(<ShopScreen />);
      await opened();
      expect(listeners).toHaveLength(0);
      expect(mockGuard.options).toHaveBeenLastCalledWith({ gestureEnabled: true });
      await edit();
      expect(mockGuard.options).toHaveBeenLastCalledWith({ gestureEnabled: false });
      // Карточка под правкой жива: вернулся — она там, где её оставили.
      expect(screen.getByTestId("shop-page")).toBeTruthy();
      let taken = false;
      act(() => { taken = listeners.at(-1)?.() ?? false; });
      expect(taken).toBe(true);
      await closed();
      expect(listeners).toHaveLength(0);
      expect(mockGuard.options).toHaveBeenLastCalledWith({ gestureEnabled: true });
      expect(mockRouter.back).not.toHaveBeenCalled();
    } finally { Platform.OS = os; heard.mockRestore(); }
  });
});

describe("клавиатура", () => {
  const hung = watchKeyboard();
  const name = () => screen.getByTestId("shop-name");

  it("сохранили с курсором в поле — над карточкой она не остаётся", async () => {
    show(<ShopScreen />);
    await edit();
    tapField(name());
    type("name", "Хумо 2");
    fireEvent.click(screen.getByText("Сохранить"));
    await closed();
    expect(api.updateShop).toHaveBeenCalledWith(5, { name: "Хумо 2" });
    expect(hung).toEqual([]);
  });

  it("ничего не поправили — «Сохранить» и стрелка тоже", async () => {
    show(<ShopScreen />);
    for (const leave of [() => fireEvent.click(screen.getByText("Сохранить")), arrow]) {
      await edit();
      tapField(name());
      leave();
      expect(typingIn()).toBeNull();
      await keyboardAway();
      await closed();
    }
    expect(hung).toEqual([]);
  });
});
