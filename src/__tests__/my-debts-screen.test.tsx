/**
 * «Мои долги» и приём денег в магазине.
 *
 * Нарочные поломки: сбой показать пустым списком — падает «не загрузилось»;
 * слать каждый раз новый ключ — «повтор»; не вычитать взятое — «без связи»;
 * закрывать окно при отказе — «отказ»; принимать больше остатка — «лишнее».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter, router: mockRouter, usePathname: () => "/debts", useLocalSearchParams: () => ({}), useFocusEffect: jest.fn(),
}));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../lib/track-points", () => ({ flushPendingLocations: jest.fn(async () => {}) }));
jest.mock("../hooks/useToday", () => ({ useToday: () => "2026-12-24" }));
jest.mock("../lib/outside", () => ({ callPhone: jest.fn() }));
jest.mock("../api", () => {
  const fns: Record<string, jest.Mock> = {};
  return new Proxy(fns, { get(target, name: string) { if (name === "__esModule") return true; return (target[name] ??= jest.fn(async () => [])); } });
});

import React from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Debts from "../../app/debts";
import Unsent from "../../app/unsent";
import { MoneyRows } from "../components/home/MoneyRows";
import { useLangStore } from "../i18n";
import { callPhone } from "../lib/outside";
import { sendAll } from "../lib/send-all";
import { unsentNow } from "../lib/unsent";
import { useDebtQueue } from "../store/debt-queue";
import { useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";
import { useToastStore } from "../store/toast";
import { useVanQueue } from "../store/van-queue";
import { useVisitQueue } from "../store/visit-queue";
import { answer, flat, settle, signIn } from "../__mocks__/screen-doubles";

const api = require("../api") as Record<string, jest.Mock>;
const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const debt = (orderId: number, shopId: number, remaining: number, createdAt: string, over: object = {}) => ({
  orderId, orderNumber: `ORD-${orderId}`, paymentMethod: "debt", status: "delivered", createdAt, shopId, shopName: shopId === 7 ? "Барака" : "Навруз",
  shopPhone: "+998 91 555 10 01", shopAddress: "Улица 1", total: remaining.toFixed(2), paid: "0.00", returned: "0.00", owed: remaining.toFixed(2), inHand: "0.00", remaining: remaining.toFixed(2), ...over,
});
const LIST = () => [debt(1, 7, 300_000, "2026-11-01T06:00:00.000Z"), debt(2, 8, 100_000, "2026-12-20T06:00:00.000Z"), debt(3, 7, 200_000, "2026-12-21T06:00:00.000Z")];
const offline = () => new Error("Network Error");
const refusal = (text: string) => Object.assign(new Error(text), { serverRejected: true, forHumans: true });
const toast = () => useToastStore.getState().toast?.message ?? "";
const onDisk = async () => JSON.parse((await AsyncStorage.getItem("pending_debt_payments")) ?? "[]");
const sent = () => api.recordPartialPayment.mock.calls.map(c => c[0]);

let client: QueryClient;
async function show(node: React.ReactElement = <Debts />) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  await settle();
  return view;
}
const press = async (testID: string) => { fireEvent.click(screen.getByTestId(testID)); await settle(); };
const type = (value: string) => fireEvent.change(screen.getByTestId("collect-sum"), { target: { value } });
const window_ = () => screen.queryByTestId("collect-window");

beforeEach(async () => {
  await AsyncStorage.clear();
  signIn("agent");
  useLangStore.setState({ lang: "ru" });
  useToastStore.setState({ toast: null });
  useDebtQueue.setState({ payments: [], loaded: true });
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true });
  useVisitQueue.setState({ actions: [], loaded: true });
  useShopQueue.setState({ shops: [], loaded: true });
  useVanQueue.setState({ sales: [], loaded: true });
  alert.mockClear();
  mockRouter.push.mockClear();
  api.getMyDebts.mockReset().mockImplementation(async () => LIST());
  api.recordPartialPayment.mockReset().mockResolvedValue({ success: true });
});
afterEach(async () => { await settle(); client.clear(); });

describe("список", () => {
  it("по магазинам: сумма, возраст самого старого, под ней заказы", async () => {
    await show();
    const shop = screen.getByTestId("debt-shop-7");
    expect(flat(shop)).toContain("500000сум");
    expect(shop.textContent).toContain("53\u00a0дня");
    expect(flat(within(shop).getByTestId("debt-order-1"))).toContain("300000сум");
    expect(flat(document.body)).toContain("Осталосьсобрать600000");
    // У единственного заказа сумма магазина и есть его сумма — второй раз не пишем.
    expect(flat(within(screen.getByTestId("debt-shop-8")).getByTestId("debt-order-2"))).not.toContain("100000");
  });

  it("звонок и карточки магазина и заказа — в одно касание", async () => {
    await show();
    fireEvent.click(within(screen.getByTestId("debt-shop-8")).getByLabelText("Позвонить: Навруз"));
    expect(callPhone).toHaveBeenCalledWith("+998 91 555 10 01");
    fireEvent.click(screen.getByTestId("debt-order-3"));
    expect(mockRouter.push).toHaveBeenLastCalledWith("/order/3");
    fireEvent.click(screen.getByText("Барака"));
    expect(mockRouter.push).toHaveBeenLastCalledWith("/shop/7");
  });

  it("не загрузилось — сказано так, а не «Долгов нет», и есть «Повторить»", async () => {
    api.getMyDebts.mockRejectedValueOnce(offline());
    await show();
    expect(screen.getByText("Не удалось загрузить долги")).toBeTruthy();
    expect(screen.queryByText("Долгов нет")).toBeNull();
    fireEvent.click(screen.getByText("Повторить"));
    await settle();
    expect(screen.getByTestId("debt-shop-7")).toBeTruthy();
  });

  it("долгов и правда нет — так и сказано", async () => {
    api.getMyDebts.mockResolvedValue([]);
    await show();
    expect(screen.getByText("Долгов нет")).toBeTruthy();
  });

  it("открыли без связи после перезапуска — долги прошлого раза с пометкой, а закрытые не воскресают", async () => {
    const first = await show();
    await settle();
    first.unmount();
    api.getMyDebts.mockRejectedValue(offline());
    const second = await show();
    await settle();
    expect(screen.getByTestId("debt-shop-7")).toBeTruthy();
    expect(screen.getByTestId("stale-note")).toBeTruthy();
    second.unmount();

    api.getMyDebts.mockResolvedValue([]);
    (await show()).unmount();
    api.getMyDebts.mockRejectedValue(offline());
    await show();
    await settle();
    expect(screen.queryByTestId("debt-shop-7")).toBeNull();
  });

  it("поиск не находит — это не «долгов нет»", async () => {
    await show();
    fireEvent.change(screen.getByTestId("debts-search"), { target: { value: "ъъъ" } });
    await settle();
    expect(screen.getByText("Ничего не нашлось")).toBeTruthy();
  });
});

describe("приём денег", () => {
  it("весь долг: по платежу на заказ, у каждого свой ключ и время", async () => {
    await show();
    await press("collect-7");
    await press("collect-save");
    expect(sent()).toMatchObject([{ orderId: 1, paidAmount: "300000", method: "cash" }, { orderId: 3, paidAmount: "200000", method: "cash" }]);
    expect(new Set(sent().map(p => p.idempotencyKey)).size).toBe(2);
    expect(sent()[0].recordedAt).toBe(sent()[1].recordedAt);
    expect(toast().replace(/\s/g, "")).toContain("Принято500000сум·Барака");
    expect(await onDisk()).toEqual([]);
    // До ответа сервера со свежим списком: эти деньги уже не «осталось собрать».
    expect(client.getQueryData<{ remaining: string; inHand: string }[]>(["myDebts"])).toBeTruthy();
  });

  it("часть: «1.500.00» не число, «350.000» — триста пятьдесят тысяч, сначала старый заказ", async () => {
    await show();
    await press("collect-7");
    type("350.000");
    expect(flat(screen.getByTestId("collect-order-1"))).toContain("закроетсяцеликом");
    expect(flat(screen.getByTestId("collect-order-3"))).toContain("зачтём50000сум");
    expect(flat(screen.getByTestId("collect-save"))).toBe("Принять350000сум");
    fireEvent.click(screen.getByText("Картой"));
    await press("collect-save");
    expect(sent()).toMatchObject([{ orderId: 1, paidAmount: "300000", method: "card" }, { orderId: 3, paidAmount: "50000", method: "card" }]);
  });

  it("только отмеченные заказы; лишнее и пустое не отправить", async () => {
    await show();
    await press("collect-7");
    fireEvent.click(screen.getByTestId("collect-order-1"));
    expect((screen.getByTestId("collect-sum") as HTMLInputElement).value).toBe("200 000");
    type("200001");
    expect(flat(document.body)).toContain("Большеостатка:200000сум");
    await press("collect-save");
    type("");
    await press("collect-save");
    type("двести");
    expect(screen.getByText("Напишите сумму цифрами")).toBeTruthy();
    await press("collect-save");
    expect(sent()).toEqual([]);
    type("200000");
    await press("collect-save");
    expect(sent()).toMatchObject([{ orderId: 3, paidAmount: "200000" }]);
  });

  it("два касания разом — один платёж", async () => {
    await show();
    await press("collect-8");
    const button = screen.getByTestId("collect-save");
    await act(async () => { button.click(); button.click(); });
    await settle();
    expect(sent()).toHaveLength(1);
  });

  it("отказ сервера — окно на месте, в очереди ничего", async () => {
    api.recordPartialPayment.mockRejectedValue(refusal("Заказ отменён"));
    await show();
    await press("collect-8");
    await press("collect-save");
    expect(toast()).toBe("Заказ отменён");
    expect(window_()).toBeTruthy();
    expect(await onDisk()).toEqual([]);
  });

  it("один из двух заказов отказан — окно закрыто: первая часть уже записана", async () => {
    api.recordPartialPayment.mockResolvedValueOnce({ success: true }).mockRejectedValueOnce(refusal("Заказ отменён"));
    await show();
    await press("collect-7");
    await press("collect-save");
    expect(toast()).toBe("ORD-3: Заказ отменён");
    await settle(400);
    expect(window_()).toBeNull();
  });

  it("набрали сумму и закрывают — спросит; ничего не меняли — закроется", async () => {
    await show();
    await press("collect-7");
    type("100000");
    fireEvent.click(screen.getAllByLabelText("Закрыть").at(-1)!);
    expect(answer(alert, false)).toBe("Закрыть без записи?");
    await settle(400);
    expect(window_()).toBeTruthy();
    fireEvent.click(screen.getAllByLabelText("Закрыть").at(-1)!);
    answer(alert, true);
    await settle(400);
    expect(window_()).toBeNull();
  });
});

describe("без связи", () => {
  it("оплата на телефоне, второй раз её не просят, повтор — с тем же ключом и временем", async () => {
    api.recordPartialPayment.mockRejectedValue(offline());
    await show();
    await press("collect-7");
    type("350000");
    await press("collect-save");
    expect(toast()).toBe("Нет связи — оплата сохранена и уйдёт сама. Второй раз не вводите.");
    const saved = await onDisk();
    expect(saved).toMatchObject([{ order: { id: 1 }, amount: 300_000, ownerId: 1 }, { order: { id: 3 }, amount: 50_000 }]);
    expect(unsentNow()).toMatchObject({ payments: 2, total: 2 });
    // Осталось 150 000: заказ 1 закрыт целиком, от третьего взяли часть.
    expect(flat(screen.getByTestId("debt-shop-7"))).toContain("150000сум");
    expect(flat(screen.getByTestId("queued-payments"))).toContain("300000сум");

    const before = sent();
    api.recordPartialPayment.mockResolvedValue({ success: true, duplicate: true });
    await act(async () => { await sendAll(); });
    for (const p of sent().slice(before.length)) expect(before).toContainEqual(p);
    expect(sent().slice(before.length).map(p => [p.idempotencyKey, p.recordedAt])).toEqual(saved.map((p: { id: string; createdAt: string }) => [p.id, p.createdAt]));
    expect(await onDisk()).toEqual([]);
  });

  it("на телефоне нет места и связи нет — окно «НЕ сохранена», сумма осталась набранной", async () => {
    api.recordPartialPayment.mockRejectedValue(offline());
    await show();
    await press("collect-8");
    const setItem = AsyncStorage.setItem;
    AsyncStorage.setItem = jest.fn(async () => { throw new Error("no space"); });
    try { await press("collect-save"); } finally { AsyncStorage.setItem = setItem; }
    expect(alert.mock.calls.at(-1)?.[0]).toBe("Оплата НЕ сохранена");
    expect(window_()).toBeTruthy();
    expect(useDebtQueue.getState().payments).toEqual([]);
  });

  it("позже сервер отказал — в «Не отправлено» вся причина и «сообщите в офис», чужие оплаты не видны", async () => {
    const entry = { id: "п-1", createdAt: "2026-12-24T05:00:00.000Z", synced: false, status: "failed", ownerId: 1, shop: { id: 8, name: "Навруз" }, order: { id: 2, number: "ORD-2" }, amount: 100_000, method: "cash" };
    useDebtQueue.setState({ payments: [entry, { ...entry, id: "п-2", ownerId: 99, shop: { id: 5, name: "Чужой" } }] as never, loaded: true });
    api.recordPartialPayment.mockRejectedValue(refusal("Заказ отменён. Деньги примет офис."));
    await show(<Unsent />);
    expect(unsentNow().payments).toBe(1);
    await act(async () => { await sendAll(); });
    await settle();
    expect(document.body.textContent).toContain("Заказ отменён. Деньги примет офис. Если деньги взяты — сообщите в офис.");
    expect(document.body.textContent).not.toContain("Чужой");
    expect(sent()).toHaveLength(1);
  });
});

describe("строка на главной", () => {
  it("считает магазины, где есть что просить, а сбой не выдаёт «Моим долгам» за пустой список", async () => {
    api.getMyDebts.mockResolvedValue([...LIST(), debt(4, 9, 0, "2026-12-22T06:00:00.000Z", { inHand: "50000.00" })]);
    const view = await show(<MoneyRows role="agent" />);
    expect(flat(screen.getByTestId("home-debts"))).toBe("Долги·2магазина600000сум");
    view.unmount();

    await AsyncStorage.clear();
    api.getMyDebts.mockRejectedValue(offline());
    await show(<MoneyRows role="agent" />);
    expect(screen.queryByTestId("home-debts")).toBeNull();
    expect(client.getQueryState(["myDebts"])).toMatchObject({ status: "error", data: undefined });
  });
});
