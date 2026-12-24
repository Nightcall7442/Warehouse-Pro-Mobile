/**
 * Продажа с машины по шагам и страница самой машины.
 *
 *   · магазины — ближайшие первыми, поиск спрашивает сервер один раз на слово;
 *   · цена в списке — этого магазина: прежнего за новую не выдаём;
 *   · просроченное видно, но не набрать;
 *   · о превышении лимита сказано до продажи: без связи отказ пришёл бы, когда товар отдан;
 *   · «назад» уводит на шаг, а не из продажи.
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ vanId: "7" }), useRouter: () => mockRouter, usePathname: () => "/van", useFocusEffect: jest.fn(),
}));
jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  getMyVans: jest.fn(), getVanDay: jest.fn(), getVanDebts: jest.fn(), getVanShops: jest.fn(), getVanQuote: jest.fn(), vanSale: jest.fn(),
}));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../lib/track-points", () => ({ flushPendingLocations: jest.fn(async () => {}) }));
// Место находится через секунды после открытия — как на телефоне.
const mockPlace = require("zustand").create(() => ({ location: null }));
jest.mock("../hooks/useLocation", () => ({ ...jest.requireActual("../hooks/useLocation"), useLocation: () => ({ location: mockPlace((s: { location: unknown }) => s.location), error: null, loading: false, denied: false, refresh: jest.fn(), refreshIfOlder: jest.fn() }) }));
const found = (latitude: number, longitude: number) => act(() => { mockPlace.setState({ location: { latitude, longitude } }); });
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => {}), selectionAsync: jest.fn(async () => {}), notificationAsync: jest.fn(async () => {}), performAndroidHapticsAsync: jest.fn(async () => {}), AndroidHaptics: {},
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" }, NotificationFeedbackType: { Success: "success", Error: "error" },
}));

import { Alert, BackHandler, Platform } from "react-native";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import Van from "../../app/van/index";
import Sell from "../../app/van/sell";
import * as api from "../api";
import { vanGoods, vanMoney } from "../lib/van-sale";
import { useVanQueue } from "../store/van-queue";
import { flat, settle, showScreen, signIn, typeAmount } from "../__mocks__/screen-doubles";

const mock = api as unknown as Record<string, jest.Mock>;
const LINES = [
  { productId: 1, name: "Сок", unit: "pcs", unitPrice: 100, loaded: 9, sold: 0, onHand: 9, sellable: 9 },
  { productId: 2, name: "Кефир", unit: "pcs", unitPrice: 50, loaded: 4, sold: 0, onHand: 4, sellable: 0 },
];
const DAY = { since: null, sales: [] as object[], lines: LINES, totals: { count: 0, total: 0, cash: 0, nonCash: 0, credit: 0 } };
const shop = (id: number, name: string, over = {}) => ({ id, name, ownerName: null, address: null, debt: "0", creditLimit: null, gpsLat: null, gpsLng: null, ...over });
/** Цена за штуку: у каждого магазина своя. */
let price: Record<number, number>;

beforeEach(() => {
  jest.clearAllMocks();
  signIn("courier");
  mockPlace.setState({ location: null });
  price = { 9: 90, 10: 70 };
  useVanQueue.setState({ sales: [], loaded: true });
  mock.getMyVans.mockResolvedValue([{ id: 7, name: "Газель", plate: "01 A 123 AA", items: 1, units: 5, value: 500 }]);
  mock.getVanDebts.mockResolvedValue({ people: [] });
  mock.getVanDay.mockReset().mockResolvedValue(DAY);
  mock.getVanShops.mockReset().mockResolvedValue([shop(9, "Барака"), shop(10, "Гулистон")]);
  mock.getVanQuote.mockReset().mockImplementation(async ({ shopId, items }) => ({
    total: items.reduce((n: number, i: { quantity: number }) => n + i.quantity * price[shopId], 0), lines: items.map((i: { productId: number }) => ({ productId: i.productId, price: price[shopId] })),
  }));
});

const pick = async (name: string) => { fireEvent.click(await screen.findByText(name)); };
/** До шага «деньги»: магазин и две штуки сока. */
async function toMoney(name = "Барака") {
  const view = showScreen(<Sell />);
  await pick(name);
  fireEvent.click(await screen.findByTestId("add-1"));
  await typeAmount(1, "2", "list");
  fireEvent.click(screen.getByTestId("picker-done"));
  await waitFor(() => expect(flat(screen.getByTestId("van-sale-total"))).toMatch(/^\d/));
  return view;
}

describe("магазин", () => {
  it("место есть — серверу говорят, где машина, и видно, сколько до магазина", async () => {
    found(41.550612345, 60.631798765);
    mock.getVanShops.mockResolvedValue([shop(9, "Барака", { gpsLat: "41.5516", gpsLng: "60.6318" })]);
    showScreen(<Sell />);
    expect(flat(await screen.findByTestId("van-shop-9"))).toContain("110м");
    expect(mock.getVanShops.mock.calls).toEqual([[undefined, { lat: 41.5506, lng: 60.6318 }]]);
  });

  it("место нашлось, когда уже ищут, — магазины под пальцем не переставляем, берём его со следующей буквой", async () => {
    showScreen(<Sell />);
    await screen.findByText("Барака");
    const field = screen.getByTestId("van-shop-search");
    fireEvent.change(field, { target: { value: "ба" } });
    await waitFor(() => expect(mock.getVanShops).toHaveBeenCalledTimes(2));
    found(41.55, 60.63);
    await settle(400);
    expect(mock.getVanShops).toHaveBeenCalledTimes(2);
    fireEvent.change(field, { target: { value: "бар" } });
    await waitFor(() => expect(mock.getVanShops).toHaveBeenLastCalledWith("бар", { lat: 41.55, lng: 60.63 }));
  });

  it("набирают название — один вопрос, прежний список на месте; не нашлось — сказано", async () => {
    showScreen(<Sell />);
    await screen.findByText("Барака");
    mock.getVanShops.mockResolvedValue([]);
    const field = screen.getByTestId("van-shop-search");
    for (const value of ["г", "гу", "гул "]) fireEvent.change(field, { target: { value } });
    expect(screen.getByText("Барака")).toBeTruthy();
    expect(await screen.findByText("Ничего не найдено")).toBeTruthy();
    expect(mock.getVanShops.mock.calls.slice(1).map(c => c[0])).toEqual(["гул"]);
  });

  it("не загрузились — причина и «Повторить»; тридцать — сказано, что это не все", async () => {
    mock.getVanShops.mockRejectedValueOnce(new Error("Network Error"));
    showScreen(<Sell />);
    await screen.findByText("Не удалось загрузить магазины");
    mock.getVanShops.mockResolvedValue(Array.from({ length: 30 }, (_, i) => shop(i + 1, `Магазин ${i + 1}`)));
    fireEvent.click(screen.getByText("Повторить"));
    await screen.findByText("Магазин 1");
    expect(screen.getByTestId("van-shops-more").textContent).toBe("Показаны первые 30. Нужного нет — наберите название.");
  });
});

describe("товар", () => {
  it("слова — о машине, а не о складе; просроченное не набрать", async () => {
    showScreen(<Sell />);
    await pick("Барака");
    await screen.findByTestId("add-1");
    expect(screen.queryByTestId("add-2")).toBeNull();
    expect(screen.getAllByText("Просрочено").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/склад/i);
  });

  it("цена — этого магазина; сменили магазин — его цена, а не прежнего", async () => {
    await toMoney();
    expect(flat(screen.getByTestId("line-total-1"))).toBe("180сум");
    let answerIt = (_: unknown) => {};
    mock.getVanQuote.mockImplementation(() => new Promise(resolve => { answerIt = resolve; }));
    fireEvent.click(screen.getByTestId("van-shop-change"));
    await pick("Гулистон");
    // Ответа ещё нет: чужую цену за новую не выдаём, продать нельзя.
    expect(screen.getByTestId("van-sale-total").textContent).toBe("…");
    expect(flat(screen.getByTestId("line-total-1"))).toBe("200сум");
    fireEvent.click(screen.getByTestId("van-sale-submit"));
    await settle();
    expect(mock.vanSale).not.toHaveBeenCalled();
    await act(async () => { answerIt({ total: 140, lines: [{ productId: 1, price: 70 }] }); });
    await waitFor(() => expect(flat(screen.getByTestId("van-sale-total"))).toBe("140сум"));
  });

  it("срок вышел, пока набирали: на руках девять, а продать можно одну — сказано, продать нельзя", async () => {
    const { client } = await toMoney();
    mock.getVanDay.mockResolvedValue({ ...DAY, lines: [{ ...LINES[0], sellable: 1 }] });
    await act(async () => { await client.refetchQueries({ queryKey: ["van", "day"] }); });
    expect((await screen.findByTestId("van-sale-note")).textContent).toBe("«Сок»: в машине 1, в продаже 2");
    fireEvent.click(screen.getByTestId("van-sale-submit"));
    await settle();
    expect(mock.vanSale).not.toHaveBeenCalled();
  });

  it("скидок с машины не дают, а в окне количества суммы нет: её скажет сервер", async () => {
    await toMoney();
    expect(screen.queryByTestId("line-discount-1")).toBeNull();
    fireEvent.click(screen.getByTestId("line-amount-1"));
    expect((await screen.findByTestId("amount-save")).textContent).toBe("Готово");
  });
});

describe("деньги", () => {
  it("долг выйдет за лимит — предупреждение до продажи; без долга его нет", async () => {
    mock.getVanShops.mockResolvedValue([shop(9, "Барака", { debt: "900", creditLimit: "1000" })]);
    await toMoney();
    expect(screen.queryByTestId("van-sale-limit")).toBeNull();
    fireEvent.click(screen.getByTestId("given-none"));
    expect(screen.getByTestId("van-sale-limit").textContent?.replace(/\s/g, " ")).toBe("Долг магазина станет 1 080, а лимит — 1 000. Продажу могут не принять.");
  });

  it("сумму посчитать не удалось — причина и «Повторить», прежней суммы нет", async () => {
    await toMoney();
    mock.getVanQuote.mockRejectedValue(new Error("Network Error"));
    fireEvent.click(screen.getByTestId("line-plus-1"));
    const again = await screen.findByTestId("van-sale-again");
    expect(screen.getByTestId("van-sale-total").textContent).toBe("…");
    mock.getVanQuote.mockResolvedValue({ total: 270, lines: [{ productId: 1, price: 90 }] });
    fireEvent.click(again);
    await waitFor(() => expect(flat(screen.getByTestId("van-sale-total"))).toBe("270сум"));
    expect(screen.queryByTestId("van-sale-note")).toBeNull();
  });

  it("счёт: вся сумма, часть, ничего; пока сумма неизвестна, «больше» не говорим", () => {
    expect(vanMoney(500, { given: "full", sum: "", way: "card" })).toMatchObject({ paid: 500, credit: 0, method: "card", problem: null });
    expect(vanMoney(500, { given: "other", sum: "199,5", way: "cash" })).toMatchObject({ paid: 199.5, credit: 300.5, problem: null });
    expect(vanMoney(500, { given: "none", sum: "700", way: "cash" })).toMatchObject({ paid: 0, credit: 500, method: "debt", problem: null });
    expect(vanMoney(500, { given: "other", sum: "501", way: "cash" }).sumProblem).toBe("Оплата больше суммы продажи");
    expect(vanMoney(null, { given: "other", sum: "501", way: "cash" }).problem).toBeNull();
  });

  it("товар кузова: цена магазина, а пока её нет — каталога; продать можно только годное", () => {
    const [juice, kefir] = vanGoods(LINES, new Map([[1, 90]]));
    expect(juice).toMatchObject({ id: 1, unitPrice: "90", available: "9" });
    expect(kefir).toMatchObject({ id: 2, unitPrice: "50", available: "0" });
  });
});

it("«назад» на Android — на шаг, а с первого шага — из продажи", async () => {
  const listeners: Parameters<typeof BackHandler.addEventListener>[1][] = [];
  const spy = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, fn) => { listeners.push(fn); return { remove: () => { listeners.splice(listeners.indexOf(fn), 1); } }; });
  const was = Platform.OS;
  (Platform as { OS: string }).OS = "android";
  try {
    showScreen(<Sell />);
    await pick("Барака");
    await screen.findByTestId("add-1");
    let taken: unknown;
    act(() => { taken = listeners.at(-1)?.({} as never); });
    expect(taken).toBe(true);
    await waitFor(() => expect(screen.queryByTestId("van-goods")).toBeNull());
    expect(screen.getByTestId("van-shop")).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
    act(() => { taken = listeners.at(-1)?.({} as never); });
    // Первый шаг «назад» не держит: страницу закрывает сама навигация.
    expect(taken).not.toBe(true);
  } finally { (Platform as { OS: string }).OS = was; spy.mockRestore(); }
});

describe("страница машины", () => {
  const SALES = [
    { id: 31, orderNumber: "№31", shopName: "Барака", total: 640, paymentMethod: "cash", cash: 640, credit: 0, closed: true, deliveredAt: "2026-12-23T09:00:00.000Z" },
    { id: 32, orderNumber: "№32", shopName: "Гулистон", total: 400, paymentMethod: "cash", cash: 300, credit: 100, closed: false, deliveredAt: "2026-12-24T09:00:00.000Z" },
    { id: 33, orderNumber: "№33", shopName: "Чорсу", total: 200, paymentMethod: "debt", cash: 0, credit: 200, closed: false, deliveredAt: "2026-12-24T10:00:00.000Z" },
  ];

  it("продажи: касание открывает заказ, о долге и сданных деньгах сказано", async () => {
    mock.getVanDay.mockResolvedValue({ ...DAY, sales: SALES, totals: { count: 3, total: 1240, cash: 300, nonCash: 0, credit: 300 } });
    showScreen(<Van />);
    expect(flat(await screen.findByTestId("van-cash"))).toBe("300сум");
    expect(flat(screen.getByTestId("van-credit"))).toContain("300");
    fireEvent.click(screen.getByText("Продажи · 3"));
    expect(flat(screen.getByTestId("van-sale-31"))).toContain("Деньгиприняты");
    expect(flat(screen.getByTestId("van-sale-32"))).toContain("Вдолг100сум");
    // «Долг» уже назван способом оплаты — второй раз сумму не повторяем.
    expect(flat(screen.getByTestId("van-sale-33"))).not.toContain("Вдолг");
    fireEvent.click(screen.getByTestId("van-sale-32"));
    expect(mockRouter.push).toHaveBeenCalledWith("/order/32");
  });

  it("просроченное названо; всё, что осталось, просрочено — продавать нечего", async () => {
    mock.getVanDay.mockResolvedValue({ ...DAY, lines: [LINES[1]] });
    showScreen(<Van />);
    expect(flat(await screen.findByTestId("van-good-2"))).toContain("Просрочено,непродавать:4");
    fireEvent.click(screen.getByTestId("van-sell"));
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("машины нет, машина пуста, связи нет — три разных слова", async () => {
    mock.getMyVans.mockResolvedValue([]);
    const none = showScreen(<Van />);
    expect(await screen.findByText("Машина не назначена")).toBeTruthy();
    none.unmount();
    mock.getMyVans.mockResolvedValue([{ id: 7, name: "Газель", plate: null, items: 0, units: 0, value: 0 }]);
    mock.getVanDay.mockResolvedValue({ ...DAY, lines: [] });
    const empty = showScreen(<Van />);
    expect(await screen.findByText("Машина пуста")).toBeTruthy();
    empty.unmount();
    mock.getMyVans.mockRejectedValue(new Error("Network Error"));
    const spy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    showScreen(<Van />);
    expect(await screen.findByText("Не удалось загрузить машину")).toBeTruthy();
    spy.mockRestore();
  });
});
