/**
 * Телефон закрыл приложение посреди дела — набранное на месте до знака.
 *
 * Черновик заказа, анкеты и отчёта лежал на телефоне и раньше, но к нему надо
 * было дойти и ответить на вопрос. А у курьера черновика не было вовсе: он
 * отвечал на звонок у двери магазина и заново отмечал, что вернули и сколько дали.
 *
 * Приложение и страницы настоящие (__mocks__/real-app); сервер отвечает заглушкой.
 *
 * Нарочные поломки: не звать useWorkAtHand в форме — падает она; терять ключ —
 * «тот же заказ» и «тот же магазин»; спрашивать о черновике и вернувшись —
 * «без вопроса»; не гасить форму, пока отправляется, — «уже отправлялось»; не
 * записать место заново, когда не приняли, — «сервер отказал»; не сказать
 * черновику, что он продолжен, — «магазин сменили».
 */
import { back, go, phoneCloses, startApp, swipedAway, turnAway, wait } from "../__mocks__/real-app";
import React from "react";
import { Text } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import * as Picker from "expo-image-picker";
import * as realApi from "../api";
import NewOrder from "../../app/order/new";
import Deliver from "../../app/order/deliver";
import NewShop from "../../app/shop/new";
import Sell from "../../app/van/sell";
import Visit from "../../app/merchandiser/visit";
import { useQuestions } from "../lib/ask";
import { useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";
import { useToastStore } from "../store/toast";
import { useVanQueue } from "../store/van-queue";
import { useVisitQueue } from "../store/visit-queue";
import { flat, typeAmount } from "../__mocks__/screen-doubles";

jest.mock("../components/SecureImage", () => ({ SecureImage: () => null }));
jest.mock("../lib/prepare-photo", () => ({ preparePhoto: jest.fn(async (uri: string) => ({ dataUrl: `data:${uri}` })) }));
jest.mock("../lib/visit-ping", () => ({ sendVisitPing: jest.fn(async () => {}) }));

const api = realApi as unknown as Record<string, jest.Mock>;
const Plain = () => <Text>…</Text>;
const PAGES = {
  "(tabs)/index": Plain, "shop/[id]": () => <Text testID="магазин">…</Text>,
  "order/new": NewOrder, "order/deliver": Deliver, "shop/new": NewShop, "merchandiser/visit": Visit, "van/sell": Sell,
};
const SOK = { id: 2, name: "Сок", unitPrice: "12000.00", basePrice: "12000.00", unit: "pcs", available: "40.000" };
const STOP = {
  id: 5, orderNumber: "ORD-5", status: "shipped", deliveryStatus: "out_for_delivery", total: "900.00", subtotal: "900.00", discount: "0", paidTotal: "0.00", graceDays: 14,
  shop: { id: 1, name: "Альфа" }, shopName: "Альфа", items: [{ id: 71, productId: 7, productName: "Сыр", quantity: "9.00", unitPrice: "100.00", unit: "kg", subtotal: "900.00" }],
};
const VAN = { productId: 1, name: "Сок", unit: "pcs", unitPrice: 100, loaded: 9, sold: 0, onHand: 9, sellable: 9 };

let role: string;
const toast = () => useToastStore.getState().toast?.message ?? "";
/** О чём спрашивают сейчас: вопрос показывает сам корень приложения. */
const asked = () => useQuestions.getState().list.map(q => q.title);
const press = (...ids: string[]) => ids.forEach(id => fireEvent.click(screen.getByTestId(id)));
const type = (id: string, value: string) => fireEvent.change(screen.getByTestId(id), { target: { value } });
const value = (id: string) => screen.getByTestId<HTMLInputElement>(id).value;
/** Верхний шаг заказа или продажи. */
const step = (of: string, names: string[]) => names.find(s => { const layer = screen.queryByTestId(`${of}-${s}`); return layer && layer.firstElementChild?.getAttribute("aria-hidden") !== "true"; });
const orderStep = () => step("order", ["shop", "goods", "check"]);
const start = async (as: string, href: string) => { role = as; await startApp(PAGES, { id: 7, role }); await go(href); await wait(); };
/** Ушёл на звонок, телефон закрыл приложение, вернулся. */
const comesBack = async () => { await phoneCloses(); useToastStore.setState({ toast: null }); await startApp(PAGES, { id: 7, role }); await wait(); };
/** Набранное, как оно легло на телефон: номера заказа и магазина на экране не видно. */
const kept = async () => (JSON.parse((await AsyncStorage.getItem("last_place"))!) as { pages: { work: Record<string, unknown> }[] }).pages.at(-1)!.work;
const never = () => new Promise(() => {});

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  useShopQueue.setState({ shops: [], loaded: true, syncing: false });
  useVisitQueue.setState({ actions: [], loaded: true, syncing: false });
  useVanQueue.setState({ sales: [], loaded: true });
  useToastStore.setState({ toast: null });
  api.getProducts.mockResolvedValue([SOK]);
  api.getAvailableShops.mockResolvedValue([{ id: 5, name: "Лавка", city: "Хива" }, { id: 6, name: "Арзон", city: "Хива" }]);
  api.getTerritories.mockResolvedValue([]);
  api.createOrder.mockReset().mockResolvedValue({ id: 900, total: 24000 });
  api.createShop.mockReset().mockResolvedValue({ id: 77 });
  api.uploadFile.mockReset().mockImplementation(async (data: string) => `https://s3/${data.split("/").pop()}`);
  api.submitVisitReport.mockReset().mockResolvedValue({ success: true, reportId: 1 });
  api.getOrderById.mockResolvedValue(STOP);
  api.listMyDeliveries.mockResolvedValue([STOP]);
  api.completeDelivery.mockReset().mockResolvedValue({ success: true, result: "partial_returned" });
  api.getMyVans.mockResolvedValue([{ id: 7, name: "Газель", plate: "01 A 123 AA", items: 1, units: 5, value: 500 }]);
  api.getVanDay.mockResolvedValue({ since: null, sales: [], lines: [VAN], totals: { count: 0, total: 0, cash: 0, nonCash: 0, credit: 0 } });
  api.getVanDebts.mockResolvedValue({ people: [] });
  api.getVanShops.mockResolvedValue([{ id: 9, name: "Барака", ownerName: null, address: null, debt: "0", creditLimit: null, gpsLat: null, gpsLng: null }]);
  api.getVanQuote.mockImplementation(async ({ items }) => ({ total: items.reduce((n: number, i: { quantity: number }) => n + i.quantity * 90, 0), lines: items.map((i: { productId: number }) => ({ productId: i.productId, price: 90 })) }));
  api.vanSale.mockReset().mockResolvedValue({ success: true });
  useQuestions.setState({ list: [] });
});
afterEach(cleanup);

describe("новый заказ", () => {
  async function toCheck() {
    await start("agent", "/order/new?shopId=5&shopName=%D0%9B%D0%B0%D0%B2%D0%BA%D0%B0");
    press("add-2", "stepper-plus-2", "picker-done");
    type("order-notes", "к чёрному входу");
    press("pay-card");
  }

  it("шаг, товары, примечание и оплата — те же, без вопроса о черновике; уходит тот же заказ", async () => {
    await toCheck();
    expect(orderStep()).toBe("check");
    const total = flat(screen.getByTestId("order-total"));
    await phoneCloses();
    const { orderKey } = await kept();
    await startApp(PAGES, { id: 7, role });
    await wait();
    expect(orderStep()).toBe("check");
    expect(asked()).toEqual([]);
    expect(toast()).toContain("Всё набранное на месте");
    expect(flat(screen.getByTestId("order-total"))).toBe(total);
    press("order-submit");
    await wait();
    expect(api.createOrder).toHaveBeenCalledTimes(1);
    expect(api.createOrder.mock.calls[0][0]).toMatchObject({ shopId: 5, notes: "к чёрному входу", paymentMethod: "card", items: [{ productId: 2, quantity: 2 }], idempotencyKey: orderKey });
    // Ушёл — и черновиком больше не предлагается.
    await go("/order/new?shopId=5");
    await wait();
    expect(orderStep()).toBe("goods");
    expect(asked()).toEqual([]);
  });

  it("окно смахнули, а код жив — заказ тот же, и черновик его один", async () => {
    await toCheck();
    await swipedAway();
    await startApp(PAGES, { id: 7, role });
    await wait();
    expect(orderStep()).toBe("check");
    expect(value("order-notes")).toBe("к чёрному входу");
    expect(asked()).toEqual([]);
    press("order-submit");
    await wait();
    expect(api.createOrder).toHaveBeenCalledTimes(1);
    await go("/order/new?shopId=5&shopName=%D0%9B%D0%B0%D0%B2%D0%BA%D0%B0");
    await wait();
    expect(asked()).toEqual([]);
  });

  it("вернулись и магазин сменили — черновик переезжает, а не остаётся вторым", async () => {
    await toCheck();
    await comesBack();
    press("order-shop-change");
    fireEvent.click(await screen.findByTestId("order-shop-6"));
    await wait();
    press("order-submit");
    await wait();
    expect(api.createOrder.mock.calls[0][0]).toMatchObject({ shopId: 6, notes: "к чёрному входу" });
    await go("/order/new?shopId=5&shopName=%D0%9B%D0%B0%D0%B2%D0%BA%D0%B0");
    await wait();
    expect(asked()).toEqual([]);
  });

  it("не набрано, но черновик есть и о нём не ответили — спрашиваем снова, а не выбрасываем", async () => {
    await toCheck();
    await phoneCloses();
    // Место забылось (прошёл час), черновик остался.
    await AsyncStorage.removeItem("last_place");
    await startApp(PAGES, { id: 7, role });
    await go("/order/new?shopId=5&shopName=%D0%9B%D0%B0%D0%B2%D0%BA%D0%B0");
    await wait();
    expect(asked()).toEqual(["Продолжить черновик?"]);
    useQuestions.setState({ list: [] });
    await comesBack();
    expect(asked()).toEqual(["Продолжить черновик?"]);
    expect(toast()).toBe("");
  });

  it("«назад» ведёт по тем же шагам, а не вон из заказа", async () => {
    await toCheck();
    await comesBack();
    fireEvent.click(screen.getAllByLabelText("Назад").at(-1)!);
    expect(orderStep()).toBe("goods");
    expect(screen.getByTestId("stepper-2").textContent).toBe("2");
  });

  it("ничего не набрано — открыта та же страница, и говорить не о чем", async () => {
    await start("agent", "/order/new?shopId=5&shopName=%D0%9B%D0%B0%D0%B2%D0%BA%D0%B0");
    await comesBack();
    expect(orderStep()).toBe("goods");
    expect(screen.getByTestId("order-goods").textContent).toContain("Лавка");
    expect(toast()).toBe("");
  });

  it("уже отправлялся — к нему не возвращаем", async () => {
    await toCheck();
    api.createOrder.mockImplementation(never);
    press("order-submit");
    await comesBack();
    expect(orderStep()).toBeUndefined();
  });

  it("поверх заказа заводили магазин — анкета та же, тот же магазин, и заказ сразу на него", async () => {
    await start("agent", "/order/new");
    fireEvent.click(await screen.findByLabelText("Новый магазин"));
    await wait();
    type("shop-name", "Хумо");
    type("shop-phone", "+998901112233");
    await phoneCloses();
    const { key } = await kept();
    await startApp(PAGES, { id: 7, role });
    await wait();
    expect([value("shop-name"), value("shop-phone")]).toEqual(["Хумо", "+998901112233"]);
    expect(asked()).toEqual([]);
    press("shop-create");
    await wait(60);
    expect(api.createShop.mock.calls[0][0]).toMatchObject({ name: "Хумо", phone: "+998901112233", idempotencyKey: key });
    expect(screen.queryByTestId("shop-create")).toBeNull();
    expect(orderStep()).toBe("goods");
    expect(screen.getByTestId("order-goods").textContent).toContain("Хумо");
  });
});

it("отчёт о визите: отметки, цена, заметка и снимок — на месте, без вопроса", async () => {
  (Picker.launchCameraAsync as jest.Mock).mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file:///cache/shelf.jpg" }] });
  await start("merchandiser", "/merchandiser/visit?planId=31&shopId=5&shopName=X");
  fireEvent.click(screen.getByLabelText("Есть: Сок"));
  fireEvent.change(screen.getByPlaceholderText("Цена"), { target: { value: "12500" } });
  type("visit-notes", "у соседей дешевле");
  fireEvent.click(screen.getByText("Снять фото"));
  await waitFor(() => expect(screen.getAllByTestId("report-photo")).toHaveLength(1));
  await comesBack();
  expect(asked()).toEqual([]);
  expect(screen.getAllByTestId("report-photo")).toHaveLength(1);
  expect(screen.getByPlaceholderText<HTMLInputElement>("Цена").value).toBe("12500");
  expect(value("visit-notes")).toBe("у соседей дешевле");
  press("visit-send");
  fireEvent.click(await screen.findByText("Отправить"));
  await wait();
  // Снимок уже на сервере — второй раз не едет.
  expect(api.uploadFile).toHaveBeenCalledTimes(1);
  expect(api.submitVisitReport.mock.calls[0][0]).toMatchObject({ planId: 31, shopId: 5, competitorNotes: "у соседей дешевле", checklist: [{ productId: 2, present: true, price: "12500" }], photos: ["https://s3/shelf.jpg"] });
});

it("снимок полки без связи не уехал — после возврата едет сам", async () => {
  (Picker.launchCameraAsync as jest.Mock).mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file:///cache/shelf-2.jpg" }] });
  api.uploadFile.mockRejectedValueOnce(new TypeError("Network request failed"));
  await start("merchandiser", "/merchandiser/visit?planId=31&shopId=5&shopName=X");
  fireEvent.click(screen.getByText("Снять фото"));
  await waitFor(() => expect(api.uploadFile).toHaveBeenCalledTimes(1));
  await comesBack();
  expect(screen.getAllByTestId("report-photo")).toHaveLength(1);
  expect(api.uploadFile).toHaveBeenCalledTimes(2);
});

describe("курьер", () => {
  async function atTheDoor() {
    await start("courier", "/order/deliver?id=5");
    press("taken-part");
    type("return-qty-71", "2");
    press("given-other");
    type("deliver-sum", "500");
    type("deliver-notes", "остаток в пятницу");
  }

  it("сдача заказа: возврат, сумма и заметка — на месте; уходит то же", async () => {
    await atTheDoor();
    await comesBack();
    expect([value("return-qty-71"), value("deliver-sum"), value("deliver-notes")]).toEqual(["2", "500", "остаток в пятницу"]);
    expect(toast()).toContain("Всё набранное на месте");
    press("deliver-send");
    await wait();
    expect(api.completeDelivery.mock.calls[0][0]).toMatchObject({ orderId: 5, result: "partial_returned", paidAmount: "500", notes: "остаток в пятницу", returnedItems: [{ itemId: 71, returnedQty: 2 }] });
  });

  it("сдача уже отправлялась — к ней не возвращаем", async () => {
    await atTheDoor();
    let land = (_: unknown) => {};
    api.completeDelivery.mockImplementationOnce(() => new Promise(done => { land = done; }));
    press("deliver-send");
    await comesBack();
    expect(screen.queryByTestId("deliver-send")).toBeNull();
    // Долетела: очередь одна на весь файл, и следующая сдача этого заказа ждала бы её вечно.
    land({ success: true });
    await wait();
  });

  it("сервер отказал, пока шёл звонок, — сдача снова на экране: больше её нет нигде", async () => {
    await atTheDoor();
    let refuse = (_: unknown) => {};
    api.completeDelivery.mockImplementationOnce(() => new Promise((_, no) => { refuse = no; }));
    press("deliver-send");
    await wait();
    await turnAway(true);
    expect(await AsyncStorage.getItem("last_place")).toBeNull();
    refuse(Object.assign(new Error("Заказ отдан другому курьеру"), { serverRejected: true }));
    await wait();
    expect(useOfflineStore.getState().deliveryActions).toEqual([]);
    await comesBack();
    expect([value("return-qty-71"), value("deliver-sum"), value("deliver-notes")]).toEqual(["2", "500", "остаток в пятницу"]);
    expect(toast()).toContain("Всё набранное на месте");
  });

  it("продажа с машины: магазин, товар и деньги — на месте; продаётся один раз", async () => {
    await start("courier", "/van/sell?vanId=7");
    fireEvent.click(await screen.findByText("Барака"));
    fireEvent.click(await screen.findByTestId("add-1"));
    await typeAmount(1, "2", "list");
    press("picker-done", "given-none");
    await comesBack();
    expect(step("van", ["shop", "goods", "money"])).toBe("money");
    await waitFor(() => expect(flat(screen.getByTestId("van-sale-total"))).toBe("180сум"));
    api.vanSale.mockImplementation(never);
    press("van-sale-submit");
    await wait();
    // «В долг» выбрали до звонка.
    expect(api.vanSale.mock.calls[0][0]).toMatchObject({ vanId: 7, shopId: 9, items: [{ productId: 1, quantity: 2 }], paidAmount: 0 });
    await comesBack();
    expect(screen.queryByTestId("van-sale-submit")).toBeNull();
  });
});

it("вернувшееся набранное по-прежнему бережётся: уйти со страницы — только с вопросом", async () => {
  await start("courier", "/order/deliver?id=5");
  press("given-other");
  type("deliver-sum", "500");
  await comesBack();
  await back();
  expect(value("deliver-sum")).toBe("500");
  expect(asked()).toHaveLength(1);
});
