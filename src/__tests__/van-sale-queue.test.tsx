/**
 * Продажа с машины, когда связь подводит.
 *
 *   · ответ потерялся — продажа на телефоне, экран закрыт, уйдёт сама с тем же
 *     ключом и временем: раньше водитель набирал её снова и товар списывался дважды;
 *   · приложение закрыли посреди отправки — то же самое;
 *   · отказ — экран открыт, в очереди ничего; отказ позже — видно в «Не отправлено»;
 *   · отданное без связи второй раз не продать;
 *   · «150.000» — это сто пятьдесят тысяч.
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
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));

import React from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePreventRemove } from "expo-router/react-navigation";
import Unsent from "../../app/unsent";
import Van from "../../app/van/index";
import Sell from "../../app/van/sell";
import * as api from "../api";
import { sendAll } from "../lib/send-all";
import { unsentNow } from "../lib/unsent";
import { useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";
import { useToastStore } from "../store/toast";
import { afterQueued, useVanQueue } from "../store/van-queue";
import { useVisitQueue } from "../store/visit-queue";
import { answer, flat, settle, showScreen, signIn, typeAmount } from "../__mocks__/screen-doubles";

const mock = api as unknown as Record<string, jest.Mock>;
const guard = usePreventRemove as jest.Mock;
const LINE = { productId: 1, name: "Сок", unit: "pcs", unitPrice: 100_000, loaded: 5, sold: 0, onHand: 5, sellable: 5 };
const DAY = { since: null, sales: [], lines: [LINE], totals: { count: 0, total: 0, cash: 0, nonCash: 0, credit: 0 } };
const offline = () => new Error("Network Error");
const refusal = (text: string) => Object.assign(new Error(text), { serverRejected: true, forHumans: true });
const toast = () => useToastStore.getState().toast?.message ?? "";
const queue = () => useVanQueue.getState().sales;
const onDisk = async () => JSON.parse((await AsyncStorage.getItem("pending_van_sales")) ?? "[]");
const isGuarded = () => guard.mock.calls.at(-1)[0];

let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  signIn("courier");
  useVanQueue.setState({ sales: [], loaded: true });
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true });
  useVisitQueue.setState({ actions: [], loaded: true });
  useShopQueue.setState({ shops: [], loaded: true });
  useToastStore.setState({ toast: null });
  mock.getMyVans.mockResolvedValue([{ id: 7, name: "Газель", plate: null, items: 1, units: 5, value: 500_000 }]);
  mock.getVanDebts.mockResolvedValue({ people: [] });
  mock.getVanDay.mockReset().mockResolvedValue(DAY);
  mock.getVanShops.mockResolvedValue([{ id: 9, name: "Барака", ownerName: null, address: null, debt: "0", creditLimit: null }]);
  mock.getVanQuote.mockReset().mockImplementation(async ({ items }) => ({ total: items[0].quantity * 90_000, lines: [{ productId: 1, price: 90_000 }] }));
  mock.vanSale.mockReset().mockResolvedValue({ id: 5, orderNumber: "№5", total: 180_000, idempotent: false });
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => alert.mockRestore());

/** О какой сумме спросили: вопрос о цене за штуку — не о набранном. */
const askedFor = (quantity: number) => mock.getVanQuote.mock.calls.filter(([q]) => q.items[0].quantity === quantity).length;

/** Экран продажи: магазин выбран, две штуки сока, открыт шаг «деньги», сумма посчитана. */
async function filled() {
  const view = showScreen(<Sell />);
  fireEvent.click(await screen.findByText("Барака"));
  fireEvent.click(await screen.findByTestId("add-1"));
  await typeAmount(1, "2", "list");
  fireEvent.click(screen.getByTestId("picker-done"));
  await waitFor(() => expect(flat(screen.getByTestId("van-sale-total"))).toContain("180000"));
  return view;
}
const submit = () => screen.getByTestId("van-sale-submit");
const press = async () => { fireEvent.click(submit()); await settle(); };

describe("связь пропала", () => {
  it("ответ потерялся — продажа на телефоне, экран закрыт, повтор с тем же ключом и временем", async () => {
    mock.vanSale.mockRejectedValueOnce(offline());
    await filled();
    await press();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(toast()).toMatch(/^Нет связи — продажа сохранена и уйдёт сама/);
    const [entry] = await onDisk();
    expect(entry).toMatchObject({ status: "failed", vanId: 7, shop: { id: 9, name: "Барака" }, total: 180_000, paid: 180_000, method: "cash", ownerId: 1 });

    await act(async () => { await sendAll(); });
    const [first, second] = mock.vanSale.mock.calls.map(c => c[0]);
    expect(second).toEqual(first);
    expect(second).toMatchObject({ idempotencyKey: entry.id, recordedAt: entry.createdAt, items: [{ productId: 1, quantity: 2 }] });
    expect(await onDisk()).toEqual([]);
  });

  it("до ответа продажа уже на диске: закроет система приложение — уйдёт при следующем запуске", async () => {
    let answerIt = (_: unknown) => {};
    mock.vanSale.mockReturnValueOnce(new Promise(resolve => { answerIt = resolve; }));
    await filled();
    await press();
    const [entry] = await onDisk();
    expect(entry).toMatchObject({ status: "sending", total: 180_000 });

    // Новый запуск: в памяти пусто, всё известное — на диске.
    let restarted: typeof import("../store/van-queue") | undefined;
    jest.isolateModules(() => {
      jest.doMock("@react-native-async-storage/async-storage", () => ({ __esModule: true, default: AsyncStorage }));
      restarted = require("../store/van-queue");
    });
    await restarted!.useVanQueue.getState().load();
    expect(restarted!.useVanQueue.getState().sales).toMatchObject([{ id: entry.id, status: "pending" }]);
    await act(async () => { answerIt({ id: 5, orderNumber: "№5", total: 180_000 }); await Promise.resolve(); });
    await settle();
  });

  it("на телефоне нет места и связи нет — окно «НЕ сохранена», экран на месте", async () => {
    mock.vanSale.mockRejectedValue(offline());
    await filled();
    const setItem = AsyncStorage.setItem;
    AsyncStorage.setItem = jest.fn(async () => { throw new Error("no space"); });
    try { await press(); } finally { AsyncStorage.setItem = setItem; }
    expect(alert.mock.calls[0][0]).toBe("Продажа НЕ сохранена");
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(queue()).toEqual([]);
  });

  it("два касания разом — одна продажа", async () => {
    await filled();
    const button = submit();
    await act(async () => { button.click(); button.click(); });
    await settle();
    expect(mock.vanSale).toHaveBeenCalledTimes(1);
  });
});

describe("сервер отказал", () => {
  it("на экране — причина его словами, экран открыт, остаток и цена спрошены заново; новая попытка — с новым ключом", async () => {
    mock.vanSale.mockRejectedValueOnce(refusal("Цена изменилась — проверьте сумму и продайте ещё раз"));
    await filled();
    const asked = [mock.getVanDay.mock.calls.length, mock.getVanQuote.mock.calls.length];
    await press();
    expect(toast()).toBe("Цена изменилась — проверьте сумму и продайте ещё раз");
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(await onDisk()).toEqual([]);
    expect(mock.getVanDay.mock.calls.length).toBeGreaterThan(asked[0]);
    expect(mock.getVanQuote.mock.calls.length).toBeGreaterThan(asked[1]);

    await press();
    const [a, b] = mock.vanSale.mock.calls.map(c => c[0].idempotencyKey);
    expect(b).not.toBe(a);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("позже, без человека — остаётся на странице «Не отправлено» с причиной и выходом", async () => {
    mock.vanSale.mockRejectedValueOnce(offline()).mockRejectedValue(refusal("«Сок»: в машине годного 1, а в продаже 2"));
    const view = await filled();
    await press();
    view.unmount();
    await act(async () => { await sendAll({ now: true }); });
    expect(toast()).toBe("«Барака»: продажа не принята. «Сок»: в машине годного 1, а в продаже 2");
    expect(unsentNow()).toMatchObject({ sales: 0, total: 0, refused: 1 });

    showScreen(<Unsent />);
    expect(screen.getByText("Продажи с машины")).toBeTruthy();
    expect(screen.getByText("«Сок»: в машине годного 1, а в продаже 2. Если товар отдан — сообщите в офис.")).toBeTruthy();
    fireEvent.click(screen.getByText("Удалить из очереди"));
    expect(answer(alert, true)).toBe("Удалить из очереди?");
    await settle();
    expect(await onDisk()).toEqual([]);
  });
});

describe("пока продажа ждёт отправки", () => {
  const SALE = { id: "k1", vanId: 7, shop: { id: 9, name: "Барака" }, items: [{ productId: 1, quantity: 2 }], method: "cash" as const, paid: 180_000, total: 180_000, createdAt: new Date().toISOString(), synced: false, ownerId: 1, status: "pending" as const };

  it("отданный товар второй раз не продать", async () => {
    useVanQueue.setState({ sales: [SALE] });
    showScreen(<Sell />);
    fireEvent.click(await screen.findByText("Барака"));
    fireEvent.click(await screen.findByTestId("add-1"));
    fireEvent.click(screen.getByTestId("amount-1"));
    fireEvent.change(await screen.findByTestId("amount-input"), { target: { value: "4" } });
    expect(screen.getByText("В машине только 3 шт")).toBeTruthy();
    fireEvent.click(screen.getByTestId("amount-save"));
    await settle(400);
    expect(askedFor(4)).toBe(0);
  });

  it("набрали две, а продажа без связи забрала почти всё — сказано у кнопки, продать нельзя", async () => {
    await filled();
    act(() => { useVanQueue.setState({ sales: [{ ...SALE, items: [{ productId: 1, quantity: 4 }] }] }); });
    expect(screen.getByTestId("van-sale-note").textContent).toBe("«Сок»: в машине 1, в продаже 2");
    expect(screen.getByTestId("van-sale-total").textContent).toBe("…");
    await press();
    expect(mock.vanSale).not.toHaveBeenCalled();
  });

  it("на странице машины: остаток без неё, наличные названы отдельно, сама продажа — строкой", async () => {
    useVanQueue.setState({ sales: [SALE, { ...SALE, id: "k2", ownerId: 2 }, { ...SALE, id: "k3", vanId: 8 }] });
    showScreen(<Van />);
    expect(flat(await screen.findByTestId("van-unsent-cash"))).toMatch(/^иещё180000/);
    expect(screen.getByText("Не отправлено")).toBeTruthy();
    expect(screen.getAllByText("Барака")).toHaveLength(1);
    expect(screen.getByText("продано 2 из 5")).toBeTruthy();
    expect(screen.getByText("3 шт")).toBeTruthy();
  });

  it("остаток не уходит в минус, чужие товары не трогаются", () => {
    const other = { ...LINE, productId: 2 };
    expect(afterQueued([{ ...LINE, onHand: 1, sellable: 0 }, other], [SALE])).toEqual([{ ...LINE, onHand: 0, sellable: 0, sold: 2 }, other]);
    expect(afterQueued([{ ...LINE, onHand: 0.3, sellable: 0.3 }], [{ ...SALE, items: [{ productId: 1, quantity: 0.1 }] }])[0]).toMatchObject({ onHand: 0.2, sellable: 0.2 });
  });
});

describe("деньги", () => {
  const type = (value: string) => {
    if (!screen.queryByTestId("van-sale-sum")) fireEvent.click(screen.getByTestId("given-other"));
    fireEvent.change(screen.getByTestId("van-sale-sum"), { target: { value } });
  };
  const note = () => screen.queryByTestId("van-sale-note")?.textContent ?? null;

  it("«150.000» — сто пятьдесят тысяч, остальное магазину в долг", async () => {
    await filled();
    type("150.000");
    expect(flat(screen.getByTestId("van-sale-credit"))).toContain("30000");
    await press();
    expect(mock.vanSale.mock.calls[0][0]).toMatchObject({ paidAmount: 150_000, expectedTotal: 180_000 });
  });

  it("больше суммы, ноль и не число — сказано до отправки", async () => {
    await filled();
    type("200 000");
    expect(note()).toBe("Оплата больше суммы продажи");
    type("0");
    expect(note()).toBe("Напишите, сколько отдали");
    type("12а");
    expect(note()).toMatch(/^Сумма не читается/);
    await press();
    expect(mock.vanSale).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("given-none"));
    expect(note()).toBeNull();
    expect(flat(screen.getByTestId("van-sale-credit"))).toContain("180000");
    await press();
    expect(mock.vanSale.mock.calls[0][0]).toMatchObject({ paymentMethod: "debt", paidAmount: 0 });
  });

  it("десять нажатий на «+» — один вопрос о цене, прежний итог за новый не выдаётся", async () => {
    await filled();
    const before = mock.getVanQuote.mock.calls.length;
    const plus = screen.getByTestId("line-plus-1");
    for (let i = 0; i < 3; i++) fireEvent.click(plus);
    expect(screen.getByTestId("van-sale-total").textContent).toBe("…");
    // Успели нажать «Продать», пока сумму ещё не спросили, — продажи без суммы не бывает.
    await press();
    expect(mock.vanSale).not.toHaveBeenCalled();
    await waitFor(() => expect(flat(screen.getByTestId("van-sale-total"))).toContain("450000"));
    expect(mock.getVanQuote.mock.calls.length).toBe(before + 1);
    // Пока набранное не устоялось, о цене «ничего» сервер не спрашивают.
    expect(mock.getVanQuote.mock.calls.every(([q]) => q.items.length > 0)).toBe(true);
  });
});

it("уход с набранным товаром — с вопросом, с пустым экраном — без", async () => {
  await filled();
  expect(isGuarded()).toBe(true);
  fireEvent.click(screen.getByTestId("line-drop-1"));
  expect(isGuarded()).toBe(false);
});

it("неудачное обновление не прячет загруженное: товар виден, рядом — когда загружено", async () => {
  mock.getVanDay.mockRejectedValue(offline());
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(["van", "list"], [{ id: 7, name: "Газель", plate: null, items: 1, units: 5, value: 500_000 }]);
  qc.setQueryData(["van", "day", 7], DAY);
  render(<QueryClientProvider client={qc}><Van /></QueryClientProvider>);
  await settle();
  expect(screen.getByText("Сок")).toBeTruthy();
  expect(screen.getByTestId("stale-note")).toBeTruthy();
  expect(screen.queryByText(/Не удалось загрузить/)).toBeNull();
});
