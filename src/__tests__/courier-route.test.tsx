/**
 * Рейс курьера (app/(tabs)/deliveries): что показано и что уходит.
 *
 * Было: «1.500.000» в поле наличных читалось как ноль, и заказ закрывался «без
 * денег»; карточка требовала полную сумму и при предоплате; «Выехал по всем»
 * держал человека у склада, пока сервер отвечал на каждую точку; телефон закрыл
 * приложение — и маршрута без связи не стало.
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter, useFocusEffect: jest.fn() }));
jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  listMyDeliveries: jest.fn(), getCourierKpi: jest.fn(),
  markOutForDelivery: jest.fn(), markDelivered: jest.fn(), markFailed: jest.fn(), completeDelivery: jest.fn(),
}));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../lib/outside", () => ({ callPhone: jest.fn(), openMap: jest.fn() }));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));

import React from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import Deliveries from "../../app/(tabs)/deliveries";
import * as api from "../api";
import { callPhone, openMap } from "../lib/outside";
import { FAIL_REASON_MAX } from "../lib/courier-route";
import { useOfflineStore } from "../store/offline";
import { useToastStore } from "../store/toast";
import { flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const apiMock = api as unknown as Record<string, jest.Mock>;
const stop = (id: number, over: object = {}) => ({
  id, orderNumber: `ORD-${id}`, status: "processing", deliveryStatus: "out_for_delivery", total: "1500000.00", paidTotal: "0.00", subtotal: "1500000.00", discount: "0.00",
  shopName: `Лавка ${id}`, shopAddress: "ул. Навои, 12", shopCity: "Ташкент", shopPhone: "+998901234567", shopGpsLat: "41.311", shopGpsLng: "69.279",
  createdAt: "2026-12-24T04:00:00Z", deliveredAt: null, items: [], ...over,
});
const offline = () => new Error("Network Error");
const refusal = (text: string) => Object.assign(new Error(text), { serverRejected: true, forHumans: true });
const toast = () => useToastStore.getState().toast?.message ?? "";
const marks = () => useOfflineStore.getState().deliveryActions;

let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  signIn("courier");
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  useToastStore.setState({ toast: null });
  apiMock.listMyDeliveries.mockReset().mockResolvedValue([]);
  apiMock.getCourierKpi.mockReset().mockResolvedValue(null);
  for (const mark of ["markOutForDelivery", "markDelivered", "markFailed"]) apiMock[mark].mockReset().mockResolvedValue(undefined);
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => alert.mockRestore());

const open = async (...stops: object[]) => {
  apiMock.listMyDeliveries.mockResolvedValue(stops);
  const view = showScreen(<Deliveries />);
  await screen.findByText(/Ожидают \d/);
  await settle(5);
  return view;
};
/** Кнопка в последнем системном окне. */
const choose = async (text: string) => {
  const buttons = alert.mock.calls.at(-1)?.[2] as { text: string; onPress?: () => void }[];
  await act(async () => { buttons.find(b => b.text === text)?.onPress?.(); });
};
const question = () => (alert.mock.calls.at(-1)?.slice(0, 2) ?? []).join(" ").replace(/\s/g, " ");
async function deliver(id: number, cash?: string) {
  if (cash !== undefined) fireEvent.change(screen.getByTestId(`stop-cash-${id}`), { target: { value: cash } });
  fireEvent.click(screen.getAllByText("Доставлено").at(-1)!);
}

describe("карточка", () => {
  it("при предоплате — сколько взять; оплаченный заказ денег не просит", async () => {
    await open(stop(1, { paidTotal: "400000.00" }), stop(2, { paidTotal: "1500000.00" }), stop(3));
    expect(flat(screen.getByTestId("stop-due-1"))).toContain("Взять1100000");
    expect(screen.getByTestId("stop-due-2").textContent).toBe("Оплачен — денег не брать");
    expect(screen.queryByTestId("stop-cash-2")).toBeNull();
    // Без предоплаты и от сервера прежней версии — вся сумма, как раньше.
    expect(flat(screen.getByTestId("stop-due-3"))).toMatch(/^1500000/);
  });

  it("маршрут и звонок — по тому, что известно о магазине", async () => {
    await open(stop(1), stop(2, { shopGpsLat: null, shopGpsLng: null, shopAddress: null, shopPhone: null }));
    expect(screen.getAllByText("На карте")).toHaveLength(1);
    expect(screen.getAllByText("Позвонить")).toHaveLength(1);
    fireEvent.click(screen.getByText("На карте"));
    expect(openMap).toHaveBeenCalledWith("https://yandex.ru/maps/?rtext=~41.311,69.279&rtt=auto");
    fireEvent.click(screen.getByText("Позвонить"));
    expect(callPhone).toHaveBeenCalledWith("+998901234567");
  });

  it("«Оформить подробно» открывает сдачу этого заказа", async () => {
    await open(stop(4));
    fireEvent.click(screen.getByText("Оформить подробно"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/order/deliver", params: { id: "4" } });
  });
});

describe("«Доставлено» с наличными", () => {
  it.each([["1.500.000", "1500000"], ["1 500 000", "1500000"], ["150,50", "150.50"], ["150.000", "150000"]])("«%s» — это %s", async (typed, sent) => {
    await open(stop(1));
    await deliver(1, typed);
    await choose("Да");
    await waitFor(() => expect(apiMock.markDelivered).toHaveBeenCalledWith(1, sent, expect.any(String)));
    expect(toast()).toBe("Доставлено!");
  });

  it("в вопросе — сколько взято и сколько остаётся в долг", async () => {
    await open(stop(1));
    await deliver(1, "1.000.000");
    expect(question()).toMatch(/Наличными: 1 000 000 \S+, в долг: 500 000/);
    await deliver(1, "");
    expect(question()).toMatch(/Без денег: 1 500 000 \S+ останется в долг/);
    await choose("Да");
    await waitFor(() => expect(apiMock.markDelivered).toHaveBeenCalledWith(1, undefined, expect.any(String)));
  });

  it.each([["15000000", /больше, чем осталось взять \(1 500 000\)/], ["сто тысяч", /«сто тысяч» не читается/]])("«%s» не уходит: без связи отказ пришёл бы слишком поздно", async (typed, why) => {
    await open(stop(1));
    await deliver(1, typed);
    expect(question()).toMatch(why);
    expect(alert.mock.calls.at(-1)?.[2]).toBeUndefined();
    expect(marks()).toEqual([]);
  });

  it("сдачу оставили курьеру — 500 сум сверху сервер принимает", async () => {
    await open(stop(1, { total: "99700.00" }));
    await deliver(1, "100000");
    await choose("Да");
    await waitFor(() => expect(apiMock.markDelivered).toHaveBeenCalledWith(1, "100000", expect.any(String)));
  });
});

it("пока отметка уходит, занята только её карточка; второе касание не считается", async () => {
  const answers: (() => void)[] = [];
  apiMock.markOutForDelivery.mockImplementation(() => new Promise<void>(done => { answers.push(done); }));
  await open(stop(1, { deliveryStatus: "assigned" }), stop(2, { deliveryStatus: "assigned" }));
  const [first, second] = screen.getAllByText("Взять в доставку");
  // Оба касания в одном кадре: кнопка ещё не успела погаснуть.
  act(() => { first.click(); first.click(); });
  await waitFor(() => expect(apiMock.markOutForDelivery.mock.calls).toEqual([[1]]));
  // Второе касание не сделало второй отметки и не соврало «связь слабая».
  expect(marks()).toHaveLength(1);
  expect(toast()).toBe("");
  fireEvent.click(second);
  await waitFor(() => expect(apiMock.markOutForDelivery.mock.calls).toEqual([[1], [2]]));
  // Зависший запрос держал бы очередь и дальше, в соседних проверках.
  await act(async () => { answers.forEach(done => done()); });
  await waitFor(() => expect(screen.getByText("Ожидают 0 · В пути 2")).toBeTruthy());
});

describe("«Не доставлено»", () => {
  const confirm = () => within(screen.getByTestId("fail-reason")).getByText("Не доставлено");
  const ask = async () => {
    fireEvent.click(screen.getByText("Не доставлено"));
    await screen.findByText("Почему не доставлено?");
  };

  it("без причины не уходит; причина доходит до сервера", async () => {
    await open(stop(1));
    await ask();
    fireEvent.click(confirm());
    await settle(5);
    expect(marks()).toEqual([]);
    fireEvent.click(screen.getByText("Магазин закрыт"));
    fireEvent.click(confirm());
    await waitFor(() => expect(apiMock.markFailed).toHaveBeenCalledWith(1, "Магазин закрыт", expect.any(String)));
  });

  it("своя причина — не длиннее, чем принимает сервер", async () => {
    await open(stop(1));
    await ask();
    fireEvent.click(screen.getByText("Другое"));
    const field = screen.getByPlaceholderText("Что случилось") as HTMLInputElement;
    expect(field.maxLength).toBe(FAIL_REASON_MAX);
    fireEvent.change(field, { target: { value: "  Хозяин уехал " } });
    fireEvent.click(confirm());
    await waitFor(() => expect(apiMock.markFailed).toHaveBeenCalledWith(1, "Хозяин уехал", expect.any(String)));
  });

  it("причина прошлой точки к следующей не прилипает", async () => {
    await open(stop(1), stop(2));
    fireEvent.click(screen.getAllByText("Не доставлено")[0]);
    fireEvent.click(await screen.findByText("Нет денег"));
    fireEvent.click(within(screen.getByTestId("fail-reason")).getByText("Отмена"));
    await settle(300);
    fireEvent.click(screen.getAllByText("Не доставлено")[1]);
    await screen.findByText(/ORD-2 →/);
    fireEvent.click(confirm());
    await settle(5);
    expect(marks()).toEqual([]);
  });
});

describe("«Выехал по всем»", () => {
  const assigned = (...ids: number[]) => ids.map(id => stop(id, { deliveryStatus: "assigned" }));

  it("все точки сразу «в пути», уходят по одной и по порядку, сообщение одно", async () => {
    const answers: (() => void)[] = [];
    apiMock.markOutForDelivery.mockImplementation(() => new Promise<void>(done => { answers.push(done); }));
    await open(...assigned(1, 2, 3));
    fireEvent.click(screen.getByText("Выехал по всем (3)"));
    expect(question()).toContain("3 точки перейдут «в путь»");
    await choose("Выехал");
    await waitFor(() => expect(screen.getByText("Ожидают 0 · В пути 3")).toBeTruthy());
    expect(toast()).toBe("Выехал по 3 точкам");
    // Сервер ещё не ответил на первую — вторая не пошла.
    expect(apiMock.markOutForDelivery.mock.calls).toEqual([[1]]);
    for (const n of [1, 2, 3]) {
      await waitFor(() => expect(answers).toHaveLength(n));
      await act(async () => { answers[n - 1](); });
    }
    await waitFor(() => expect(marks().every(m => m.synced)).toBe(true));
    expect(apiMock.markOutForDelivery.mock.calls).toEqual([[1], [2], [3]]);
  });

  it("без связи — то же самое: ни окон, ни ожидания", async () => {
    apiMock.markOutForDelivery.mockRejectedValue(offline());
    await open(...assigned(1, 2));
    fireEvent.click(screen.getByText("Выехал по всем (2)"));
    await choose("Выехал");
    await waitFor(() => expect(screen.getByText("Ожидают 0 · В пути 2")).toBeTruthy());
    expect(alert).toHaveBeenCalledTimes(1);
    expect(marks().map(m => m.synced)).toEqual([false, false]);
  });

  it("одна точка — кнопки нет: рядом та же самая", async () => {
    await open(...assigned(1));
    expect(screen.queryByText(/Выехал по всем/)).toBeNull();
    expect(screen.getByText("Взять в доставку")).toBeTruthy();
  });
});

describe("отметка, о которой сервер ещё не знает", () => {
  it("видна отдельно и без кнопок: вторая ушла бы следом", async () => {
    apiMock.markDelivered.mockRejectedValue(offline());
    await open(stop(1));
    await deliver(1, "");
    await choose("Да");
    expect(await screen.findByText("ЖДУТ ОТПРАВКИ")).toBeTruthy();
    expect(screen.getByText(/Записано на телефоне/)).toBeTruthy();
    expect(screen.queryByText("Оформить подробно")).toBeNull();
    expect(toast()).toBe("Нет связи — отметка сохранена и уйдёт сама");
  });

  it("принятая не возвращается «в путь», хотя список ещё прежний", async () => {
    await open(stop(1), stop(2));
    await deliver(2, "");
    await choose("Да");
    await waitFor(() => expect(screen.queryByText("ORD-2")).toBeNull());
    expect(screen.getByText("ORD-1")).toBeTruthy();
    expect(screen.getByText("Ожидают 0 · В пути 1")).toBeTruthy();
  });

  it("«выехал» без связи не мешает сдать: сервер получит обе, по порядку", async () => {
    apiMock.markOutForDelivery.mockRejectedValueOnce(offline());
    await open(stop(1, { deliveryStatus: "assigned" }));
    fireEvent.click(screen.getByText("Взять в доставку"));
    expect(await screen.findByText("Оформить подробно")).toBeTruthy();
    await deliver(1, "");
    await choose("Да");
    await waitFor(() => expect(apiMock.markDelivered).toHaveBeenCalled());
  });
});

describe("сервер отказал", () => {
  const refused = () => useOfflineStore.setState({ deliveryActions: [{
    id: "m1", action: { type: "markDelivered", orderId: 1 }, createdAt: "2026-12-24T05:00:00.000Z", synced: false, ownerId: 1, status: "failed", retryable: false, error: "Заказ уже отменён",
  }] });

  it("отказ на глазах — окном с причиной; в очереди ничего не остаётся, список перечитан", async () => {
    apiMock.markDelivered.mockRejectedValue(refusal("Заказ уже отменён"));
    await open(stop(1));
    await deliver(1, "");
    apiMock.listMyDeliveries.mockResolvedValue([]);
    await choose("Да");
    await waitFor(() => expect(question()).toBe("Отметка не принята Заказ уже отменён"));
    expect(marks()).toEqual([]);
    expect(await screen.findByText("Нет заказов на доставку")).toBeTruthy();
  });

  it("отказ, пришедший позже, — на карточке с причиной; «Повторить» отправляет снова", async () => {
    refused();
    await open(stop(1));
    expect(screen.getByText("Сервер отклонил: Заказ уже отменён")).toBeTruthy();
    fireEvent.click(screen.getByText("Повторить"));
    await waitFor(() => expect(apiMock.markDelivered).toHaveBeenCalledTimes(1));
  });

  it("«Убрать» — с вопросом; заказ возвращается в список", async () => {
    refused();
    await open(stop(1));
    fireEvent.click(screen.getByText("Убрать"));
    expect(question()).toContain("Убрать отметку?");
    expect(marks()).toHaveLength(1);
    await choose("Убрать");
    await waitFor(() => expect(marks()).toEqual([]));
    expect(await screen.findByText("Оформить подробно")).toBeTruthy();
  });
});

describe("рейс без связи", () => {
  it("открывается и после того, как телефон закрыл приложение", async () => {
    const before = await open(stop(1), stop(2));
    await settle(30);
    before.unmount();
    apiMock.listMyDeliveries.mockRejectedValue(offline());
    showScreen(<Deliveries />);
    expect(await screen.findByText("ORD-1")).toBeTruthy();
    expect(screen.getByText("ORD-2")).toBeTruthy();
    expect(await screen.findByTestId("stale-note")).toBeTruthy();
  });

  it("пустой рейс вытесняет вчерашний: утром без связи не встанут довезённые", async () => {
    (await open(stop(1))).unmount();
    await settle(30);
    (await open()).unmount();
    await settle(30);
    apiMock.listMyDeliveries.mockRejectedValue(offline());
    showScreen(<Deliveries />);
    expect(await screen.findByText("Нет заказов на доставку")).toBeTruthy();
    expect(screen.queryByText("ORD-1")).toBeNull();
  });

  it("сменщик чужой рейс не видит", async () => {
    (await open(stop(1))).unmount();
    await settle(30);
    signIn("courier", { id: 2 });
    apiMock.listMyDeliveries.mockRejectedValue(offline());
    showScreen(<Deliveries />);
    expect(await screen.findByText("Не удалось загрузить доставки")).toBeTruthy();
    expect(screen.queryByText("ORD-1")).toBeNull();
  });
});

describe("итоги месяца", () => {
  const month = (over: object = {}) => ({ delivered: 42, failed: 0, successRate: 100, workDays: 18, cashCollected: "0", ...over });

  it("под рейсом: первая точка видна сразу", async () => {
    apiMock.getCourierKpi.mockResolvedValue(month());
    await open(stop(1));
    expect(apiMock.getCourierKpi).toHaveBeenCalledWith("month");
    const page = document.body.textContent ?? "";
    expect(page.indexOf("ORD-1")).toBeLessThan(page.indexOf("Рабочих дней"));
  });

  it("месяц без доставок — прочерк, а не ноль процентов; сбой показателей экран не трогает", async () => {
    apiMock.getCourierKpi.mockResolvedValue(month({ delivered: 0, successRate: 0 }));
    const view = await open(stop(1));
    expect(await screen.findByText("—")).toBeTruthy();
    view.unmount();
    apiMock.getCourierKpi.mockRejectedValue(new Error("500"));
    await open(stop(1));
    expect(screen.getByText("ORD-1")).toBeTruthy();
    expect(screen.queryByText("Рабочих дней")).toBeNull();
  });
});
