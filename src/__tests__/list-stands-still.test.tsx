/**
 * Список не уезжает из-под пальца, пока берут заказ.
 *
 * Строка «Как в прошлый раз» приходит с сервера позже товаров и сдвигала их вниз:
 * кто целился в «В заказ», попадал в карточку. Среди магазинов это опаснее: место
 * находится через секунды, строки встают по близости, и заказ уходит соседу.
 * Поэтому место под подсказкой занято с самого начала, а касание, начатое до
 * перестановки, не считается. А пролистанный список не переставляется вовсе: с той же
 * середины продолжался бы уже другой. По близости он встаёт, когда вернулись наверх.
 *
 * Нарочные поломки: убрать useSteady из ShopStep, VanShopStep и вкладки «Магазины»; рисовать строку
 * подсказки, только когда она пришла; отдать из useHeldWhileScrolled сразу новое; забыть в нём own.
 */
const mockRouteParams: Record<string, string> = {};
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockRouteParams,
  useFocusEffect: (cb: () => void | (() => void)) => { const { useEffect } = require("react"); useEffect(() => cb(), [cb]); },
}));
jest.mock("expo-router/react-navigation", () => ({ useNavigation: () => ({ setOptions: jest.fn(), dispatch: jest.fn() }), usePreventRemove: jest.fn() }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../components/SecureImage", () => ({ SecureImage: () => null }));
jest.mock("../store/recentShops", () => ({ getRecentShopIds: jest.fn(async () => []), addRecentShop: jest.fn(async () => {}) }));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
const mockPlace = require("zustand").create(() => ({ location: null }));
jest.mock("../hooks/useLocation", () => ({ ...jest.requireActual("../hooks/useLocation"), useLocation: () => ({ location: mockPlace((s: { location: unknown }) => s.location), refresh: jest.fn(), refreshIfOlder: jest.fn() }) }));
jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  createOrder: jest.fn(), getProducts: jest.fn(), getAvailableShops: jest.fn(), getRepeatDraft: jest.fn(), getVanShops: jest.fn(),
  getMyShops: jest.fn(), getMyWorkZones: jest.fn(async () => []), getShopLights: jest.fn(async () => []), createShop: jest.fn(),
}));

import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import * as realApi from "../api";
import ShopsScreen from "../../app/(tabs)/shops";
import NewOrder from "../../app/order/new";
import { VanShopStep } from "../components/van/VanShopStep";
import { IN_FLIGHT_MS } from "../hooks/useSteady";
import { useCartStore } from "../store/cart";
import { useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";
import { settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const api = realApi as unknown as Record<"getProducts" | "getAvailableShops" | "getRepeatDraft" | "getVanShops", jest.Mock>;
const mine = (realApi as unknown as Record<"getMyShops", jest.Mock>).getMyShops;
const good = (id: number, name: string, available = "40.000") => ({ id, name, code: `K${id}`, unitPrice: "3000.00", basePrice: "3000.00", unit: "pcs", available });
/** По имени первой — дальняя, по близости — соседняя. */
const FAR = { id: 5, name: "Анор", city: "Хива", debt: "0", status: "active", gpsLat: "41.900000", gpsLng: "60.900000" };
const NEAR = { id: 6, name: "Ҳилол", city: "Хива", debt: "0", status: "active", gpsLat: "41.550000", gpsLng: "60.630000" };
const HERE = { latitude: 41.5501, longitude: 60.6301, accuracy: 12 };
const DRAFT = { shop: { id: 5, name: "Анор" }, source: { id: 40, orderNumber: "A-40", createdAt: "2026-12-20T08:00:00.000Z" }, lines: [], skipped: [], lastTime: [{ productId: 1, quantity: "2", orders: 3 }] };

let now = 1_798_000_000_000;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  for (const k of Object.keys(mockRouteParams)) delete mockRouteParams[k];
  jest.spyOn(Date, "now").mockImplementation(() => now);
  mockPlace.setState({ location: null });
  signIn("agent");
  useCartStore.setState({ carts: {} });
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  api.getProducts.mockReset().mockResolvedValue([good(1, "Вода 0,5"), good(2, "Сок")]);
  api.getAvailableShops.mockReset().mockResolvedValue([FAR, NEAR]);
  api.getRepeatDraft.mockReset().mockResolvedValue(null);
});
afterEach(() => { jest.restoreAllMocks(); });

const order = async (params: Record<string, string> = {}) => { Object.assign(mockRouteParams, params); showScreen(<NewOrder />); await settle(); };
const ids = (tag: string) => screen.getAllByTestId(new RegExp(`^${tag}-\\d+$`)).map(n => Number(n.getAttribute("data-testid")?.split("-").pop()));
const onGoods = () => Boolean(screen.queryByTestId("order-goods"));

describe("магазины", () => {
  it("место нашлось, строки переставились — прежнее касание не считается, следующее считается", async () => {
    await order();
    expect(ids("order-shop")).toEqual([5, 6]);
    act(() => { mockPlace.setState({ location: HERE }); });
    expect(ids("order-shop")).toEqual([6, 5]);

    now += IN_FLIGHT_MS - 1;
    fireEvent.click(screen.getByTestId("order-shop-6"));
    await settle();
    expect(onGoods()).toBe(false);

    now += 1;
    fireEvent.click(screen.getByTestId("order-shop-6"));
    await waitFor(() => expect(onGoods()).toBe(true));
  });

  it("первый показ и своя буква в поиске — не перестановка: нажимается сразу", async () => {
    await order();
    fireEvent.change(screen.getByTestId("order-shop-search"), { target: { value: "ҳил" } });
    expect(ids("order-shop")).toEqual([6]);
    fireEvent.click(screen.getByTestId("order-shop-6"));
    await waitFor(() => expect(onGoods()).toBe(true));
  });

  it("продажа с машины: сервер прислал ближних первыми — то же правило", async () => {
    const pick = jest.fn();
    api.getVanShops.mockResolvedValueOnce([FAR, NEAR]).mockResolvedValue([NEAR, FAR]);
    showScreen(<VanShopStep onPick={pick} onBack={jest.fn()} />);
    await waitFor(() => expect(ids("van-shop")).toEqual([5, 6]));
    act(() => { mockPlace.setState({ location: HERE }); });
    await waitFor(() => expect(ids("van-shop")).toEqual([6, 5]));
    fireEvent.click(screen.getByTestId("van-shop-6"));
    expect(pick).not.toHaveBeenCalled();
    now += IN_FLIGHT_MS;
    fireEvent.click(screen.getByTestId("van-shop-6"));
    expect(pick).toHaveBeenCalledWith(expect.objectContaining({ id: 6 }));
  });
});

describe("вкладка «Магазины»", () => {
  const cart = (name: string) => screen.getByLabelText(`Новый заказ: ${name}`);
  beforeEach(() => { useShopQueue.setState({ shops: [], loaded: true }); mine.mockReset().mockResolvedValue([FAR, NEAR]); });

  it("строки встали по близости — корзина и карточка соседа не открываются, через миг открываются", async () => {
    showScreen(<ShopsScreen />);
    await waitFor(() => expect(cart("Ҳилол")).toBeTruthy());
    now += IN_FLIGHT_MS;
    act(() => { mockPlace.setState({ location: HERE }); });
    fireEvent.click(cart("Ҳилол"));
    fireEvent.click(screen.getByText("Ҳилол"));
    expect(mockRouter.push).not.toHaveBeenCalled();

    now += IN_FLIGHT_MS;
    fireEvent.click(cart("Ҳилол"));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/order/new", params: { shopId: "6", shopName: "Ҳилол" } });
    fireEvent.click(screen.getByText("Анор"));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/shop/[id]", params: { id: "5" } });
  });

  // «Ещё летит» длилось бы, пока часы не дойдут до прежнего мига: час кнопки молчали бы.
  it("часы телефона перевели назад — строки нажимаются", async () => {
    showScreen(<ShopsScreen />);
    await waitFor(() => expect(cart("Ҳилол")).toBeTruthy());
    act(() => { mockPlace.setState({ location: HERE }); });
    now -= 3_600_000;
    fireEvent.click(cart("Ҳилол"));
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
  });

  it("заведённый без связи ушёл — всё ниже поднялось; своя буква в поиске — не перестановка", async () => {
    useShopQueue.setState({ shops: [{ localId: -1, input: { name: "Новый", address: "ул. 1" }, attempts: 0, createdAt: new Date(now).toISOString(), ownerId: 1 }] as never, loaded: true });
    showScreen(<ShopsScreen />);
    await waitFor(() => expect(cart("Анор")).toBeTruthy());
    expect(screen.getByText("Новый")).toBeTruthy();
    act(() => { useShopQueue.setState({ shops: [] }); });
    fireEvent.click(cart("Анор"));
    expect(mockRouter.push).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("shops-search"), { target: { value: "ҳил" } });
    now += IN_FLIGHT_MS;
    fireEvent.click(cart("Ҳилол"));
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
  });
});

describe("список пролистан, а место нашлось", () => {
  const scroll = (list: string, to: number) => {
    now += 100;
    const box = screen.getByTestId(list);
    box.scrollTop = to;
    fireEvent.scroll(box);
  };
  const found = () => act(() => { mockPlace.setState({ location: HERE }); });
  const names = () => screen.getAllByText(/^(Анор|Ҳилол)$/).map(n => n.textContent);
  const openShops = async () => { showScreen(<ShopsScreen />); await waitFor(() => expect(names()).toEqual(["Анор", "Ҳилол"])); };
  beforeEach(() => { useShopQueue.setState({ shops: [], loaded: true }); mine.mockReset().mockResolvedValue([FAR, NEAR]); });

  it("вкладка «Магазины»: порядок прежний и нажимается сразу; вернулись наверх — ближние первыми", async () => {
    await openShops();
    scroll("shops-list", 600);
    found();
    expect(names()).toEqual(["Анор", "Ҳилол"]);
    expect(screen.queryByText("Рядом с вами")).toBeNull();
    // Ничего не сдвинулось — и касание не пропало.
    fireEvent.click(screen.getByText("Анор"));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/shop/[id]", params: { id: "5" } });

    scroll("shops-list", 0);
    expect(names()).toEqual(["Ҳилол", "Анор"]);
    expect(screen.getByText("Рядом с вами")).toBeTruthy();
  });

  it("палец лишь дрогнул — список ещё сверху и встаёт по близости сразу", async () => {
    await openShops();
    scroll("shops-list", 12);
    found();
    expect(names()).toEqual(["Ҳилол", "Анор"]);
  });

  it("набрали букву, не возвращаясь наверх, — найденное уже по близости: список и так другой", async () => {
    await openShops();
    scroll("shops-list", 600);
    found();
    fireEvent.change(screen.getByTestId("shops-search"), { target: { value: "о" } });
    expect(names()).toEqual(["Ҳилол", "Анор"]);
  });

  it("новый заказ: то же правило, и уточнённое место порядок уже не меняет", async () => {
    await order();
    scroll("shop-picker-list", 600);
    found();
    expect(ids("order-shop")).toEqual([5, 6]);
    scroll("shop-picker-list", 0);
    expect(ids("order-shop")).toEqual([6, 5]);
    act(() => { mockPlace.setState({ location: { latitude: 41.9001, longitude: 60.9001, accuracy: 8 } }); });
    expect(ids("order-shop")).toEqual([6, 5]);
  });
});

describe("товары: место под «Как в прошлый раз»", () => {
  const slot = () => within(screen.getByTestId("last-time-slot"));

  it("занято, пока подсказка едет; пришла — кнопка на том же месте; всё положено — место не схлопнулось", async () => {
    let answer!: (draft: unknown) => void;
    api.getRepeatDraft.mockReturnValue(new Promise(done => { answer = done; }));
    await order({ shopId: "5", shopName: "Анор" });
    expect(screen.getByTestId("add-1")).toBeTruthy();
    expect(slot().queryByTestId("like-last-time")).toBeNull();
    expect(screen.queryByTestId("last-time-why")).toBeNull();

    await act(async () => { answer(DRAFT); });
    fireEvent.click(await slot().findByTestId("like-last-time"));
    await waitFor(() => expect(screen.getByTestId("stepper-1")).toBeTruthy());
    expect(slot().getByTestId("last-time-why").textContent).toBe("Всё из прошлого раза уже в заказе");
    expect(slot().queryByTestId("like-last-time")).toBeNull();
  });

  it.each([
    ["заказов ещё не было", { ...DRAFT, source: null, lastTime: [] }, "Прошлых заказов для подсказки нет"],
    ["всё кончилось", { ...DRAFT, lastTime: [{ productId: 3, quantity: "2", orders: 1 }] }, "Из прошлого раза сейчас ничего нет на складе"],
  ])("%s — сказано словами, место то же", async (_what, draft, words) => {
    api.getProducts.mockResolvedValue([good(1, "Вода 0,5"), good(3, "Чай", "0.000")]);
    api.getRepeatDraft.mockResolvedValue(draft);
    await order({ shopId: "5", shopName: "Анор" });
    expect((await slot().findByTestId("last-time-why")).textContent).toBe(words);
  });

  it("часть положена, остального нет на складе — так и сказано", async () => {
    api.getProducts.mockResolvedValue([good(1, "Вода 0,5"), good(3, "Чай", "0.000")]);
    api.getRepeatDraft.mockResolvedValue({ ...DRAFT, lastTime: [...DRAFT.lastTime, { productId: 3, quantity: "2", orders: 1 }] });
    await order({ shopId: "5", shopName: "Анор" });
    fireEvent.click(await screen.findByTestId("like-last-time"));
    expect((await slot().findByTestId("last-time-why")).textContent).toBe("Остального из прошлого раза нет на складе");
  });

  it("«в прошлый раз» — ещё строка в карточке: прежнее касание не считается, следующее считается", async () => {
    let answer!: (draft: unknown) => void;
    api.getRepeatDraft.mockReturnValue(new Promise(done => { answer = done; }));
    await order({ shopId: "5", shopName: "Анор" });
    await act(async () => { answer(DRAFT); });
    await screen.findByTestId("last-time-1");

    now += IN_FLIGHT_MS - 1;
    fireEvent.click(screen.getByTestId("add-2"));
    expect(screen.queryByTestId("stepper-2")).toBeNull();
    now += 1;
    fireEvent.click(screen.getByTestId("add-2"));
    await waitFor(() => expect(screen.getByTestId("stepper-2")).toBeTruthy());
  });

  it("набирают быстро — список стоит, каждое нажатие считается; своя буква в поиске его не останавливает", async () => {
    await order({ shopId: "5", shopName: "Анор" });
    fireEvent.click(await screen.findByTestId("add-2"));
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByTestId("stepper-plus-2"));
    expect(screen.getByTestId("stepper-2").textContent).toContain("4");
    fireEvent.change(screen.getByTestId("picker-search"), { target: { value: "вода" } });
    fireEvent.click(await screen.findByTestId("add-1"));
    await waitFor(() => expect(screen.getByTestId("stepper-1")).toBeTruthy());
  });

  it("подсказка не пришла — место пустое, но на месте; ни слов, ни ошибки", async () => {
    api.getRepeatDraft.mockRejectedValue(Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" }));
    await order({ shopId: "5", shopName: "Анор" });
    await waitFor(() => expect(screen.getByTestId("add-1")).toBeTruthy());
    expect(screen.getByTestId("last-time-slot").textContent).toBe("");
  });
});
