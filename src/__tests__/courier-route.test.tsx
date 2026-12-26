/**
 * Рейс курьера (app/(tabs)/deliveries): что показано и что уходит.
 *
 * Было: карточка требовала полную сумму и при предоплате; на экран помещалась
 * одна точка; «Выехал по всем» держал человека у склада, пока сервер отвечал на
 * каждую; телефон закрыл приложение — и маршрута без связи не стало.
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), navigate: jest.fn() };
const mockPlace = { location: null as null | { latitude: number; longitude: number; accuracy: number }, refresh: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter, useFocusEffect: jest.fn() }));
jest.mock("../hooks/useLocation", () => ({ ...jest.requireActual("../hooks/useLocation"), useLocation: () => mockPlace }));
jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  listMyDeliveries: jest.fn(), getCourierKpi: jest.fn(),
  markOutForDelivery: jest.fn(), markDelivered: jest.fn(), markFailed: jest.fn(), completeDelivery: jest.fn(),
}));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../lib/outside", () => ({ callPhone: jest.fn(), openMap: jest.fn() }));

import React from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import Deliveries from "../../app/(tabs)/deliveries";
import * as api from "../api";
import { callPhone, openMap } from "../lib/outside";
import { IN_FLIGHT_MS } from "../hooks/useSteady";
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
const assigned = (...ids: number[]) => ids.map(id => stop(id, { deliveryStatus: "assigned" }));
const NOWHERE = { shopGpsLat: null, shopGpsLng: null, shopAddress: null, shopCity: null, shopPhone: null };
const offline = () => new Error("Network Error");
const refusal = (text: string) => Object.assign(new Error(text), { serverRejected: true, forHumans: true });
const toast = () => useToastStore.getState().toast?.message ?? "";
const marks = () => useOfflineStore.getState().deliveryActions;
const press = (id: string) => fireEvent.click(screen.getByTestId(id));
const has = (id: string) => screen.queryByTestId(id) !== null;
/** Прочерк — счёта сервера нет, тогда строка говорит, сколько осталось. */
const strip = () => screen.getByText(/^Ожидают \d/).textContent;

let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  signIn("courier");
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  useToastStore.setState({ toast: null });
  mockPlace.location = null;
  mockPlace.refresh.mockReset().mockResolvedValue(null);
  apiMock.listMyDeliveries.mockReset().mockResolvedValue([]);
  apiMock.getCourierKpi.mockReset().mockResolvedValue(null);
  for (const mark of ["markOutForDelivery", "markDelivered", "markFailed"]) apiMock[mark].mockReset().mockResolvedValue(undefined);
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => alert.mockRestore());

const open = async (...stops: object[]) => {
  apiMock.listMyDeliveries.mockResolvedValue(stops);
  const view = showScreen(<Deliveries />);
  await screen.findByText(stops.length ? /^Ожидают \d/ : "Нет заказов на доставку");
  await settle(5);
  return view;
};
/** Кнопка в последнем системном окне. */
const choose = async (text: string) => {
  const buttons = alert.mock.calls.at(-1)?.[2] as { text: string; onPress?: () => void }[];
  await act(async () => { buttons.find(b => b.text === text)?.onPress?.(); });
};
const question = () => (alert.mock.calls.at(-1)?.slice(0, 2) ?? []).join(" ").replace(/\s/g, " ");
/** «Не доставлено» с причиной. */
const failWith = async (label = "Магазин закрыт") => {
  fireEvent.click(screen.getByLabelText("Не доставлено"));
  fireEvent.click(await screen.findByText(label));
  press("fail-confirm");
  await settle(5);
};

describe("точка", () => {
  it("при предоплате — сколько взять; оплаченный заказ денег не просит", async () => {
    await open(stop(1, { paidTotal: "400000.00", paymentMethod: "transfer" }), stop(2, { paidTotal: "1500000.00" }), stop(3));
    expect(flat(screen.getByTestId("stop-due-1"))).toMatch(/^Взять·перечисление1100000\D+Всего1500000,оплаченораньше400000$/);
    expect(flat(screen.getByTestId("stop-2"))).toContain("Оплачен");
    // Без предоплаты и от сервера прежней версии — вся сумма, как раньше.
    expect(flat(screen.getByTestId("stop-3"))).toContain("1500000");
    press("stop-2");
    expect(screen.getByTestId("stop-due-2").textContent).toContain("Оплачен — денег не брать");
  });

  it("развёрнута одна: следующая, а нажали другую — та", async () => {
    await open(stop(1), stop(2), ...assigned(3));
    expect([1, 2, 3].map(id => has(`stop-done-${id}`) || has(`stop-take-${id}`))).toEqual([true, false, false]);
    expect(flat(screen.getByTestId("stop-1"))).toMatch(/^1·следующаяточкаORD-1/);
    press("stop-3");
    expect([1, 2, 3].map(id => has(`stop-done-${id}`) || has(`stop-take-${id}`))).toEqual([false, false, true]);
    expect(flat(screen.getByTestId("stop-3"))).toMatch(/^3помаршрутуORD-3/);
  });

  it("маршрут и звонок — по тому, что известно о магазине", async () => {
    await open(stop(1));
    fireEvent.click(screen.getByText("Маршрут"));
    expect(openMap).toHaveBeenCalledWith("https://yandex.ru/maps/?rtext=~41.311,69.279&rtt=auto");
    fireEvent.click(screen.getByText("Позвонить"));
    expect(callPhone).toHaveBeenCalledWith("+998901234567");
  });

  it("ни адреса, ни телефона — кнопок, которым некуда вести, нет", async () => {
    await open(stop(2, NOWHERE));
    expect(screen.queryByText("Маршрут")).toBeNull();
    expect(screen.queryByText("Позвонить")).toBeNull();
    expect(screen.getByText("Адрес не указан")).toBeTruthy();
  });

  it("что обещали магазину и что просил агент — на точке, просроченное названо", async () => {
    await open(stop(1, { promisedDeliveryAt: "2020-01-09T06:00:00Z", notes: "Вход со двора" }), stop(2, { promisedDeliveryAt: new Date(Date.now() + 3_600_000).toISOString() }));
    expect(screen.getByText(/^Обещали /)).toBeTruthy();
    expect(screen.getByText("Вход со двора")).toBeTruthy();
    expect(screen.getByText(/^Привезти /)).toBeTruthy();
  });

  it("договорились в долг — курьер знает до двери, что денег могут не дать", async () => {
    await open(stop(1, { paymentMethod: "debt" }), stop(2, { paymentMethod: "debt" }));
    expect(flat(screen.getByTestId("stop-due-1"))).toMatch(/^Договорилисьвдолг1500000/);
    expect(flat(screen.getByTestId("stop-2"))).toContain("вдолг");
  });

  it("«Доставлено» и «Возврат» открывают сдачу, касание карточки — сам заказ", async () => {
    await open(stop(4));
    press("stop-done-4");
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/order/deliver", params: { id: "4" } });
    fireEvent.click(screen.getByText("Возврат"));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/order/deliver", params: { id: "4", back: "1" } });
    press("stop-4");
    expect(mockRouter.push).toHaveBeenLastCalledWith("/order/4");
    // Ни одна из них сама отметку не ставит.
    expect(marks()).toEqual([]);
  });

  it("«Взять в доставку» дважды: на месте кнопки встала «Доставлено» — второе касание её не нажимает", async () => {
    const clock = Date.now;
    let ahead = 0;
    const time = jest.spyOn(Date, "now").mockImplementation(() => clock() + ahead);
    await open(...assigned(1, 2));
    press("stop-take-1");
    await waitFor(() => expect(has("stop-done-1")).toBe(true));
    await settle(5);
    press("stop-done-1");
    expect(mockRouter.push).not.toHaveBeenCalled();
    ahead += IN_FLIGHT_MS;
    press("stop-done-1");
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/order/deliver", params: { id: "1" } });
    time.mockRestore();
  });

  it("не взятую со склада не сдать и не вернуть", async () => {
    await open(...assigned(1));
    for (const gone of ["Доставлено", "Возврат", "Не доставлено"]) expect(screen.queryByLabelText(gone)).toBeNull();
  });
});

describe("весь рейс", () => {
  const near = { shopGpsLat: "41.3111", shopGpsLng: "69.2791" }, far = { shopGpsLat: "41.40", shopGpsLng: "69.40" };

  it("ход дня — по счёту сервера; без него — сколько осталось, а не «довезено 0»", async () => {
    apiMock.getCourierKpi.mockImplementation(async (span: string) => (span === "today" ? { delivered: 6 } : null));
    const view = await open(stop(1), ...assigned(2));
    expect(screen.getByText("Довезено 6 из 8")).toBeTruthy();
    view.unmount();
    apiMock.getCourierKpi.mockRejectedValue(new Error("500"));
    await open(stop(1), ...assigned(2));
    expect(screen.getByText("Осталось 2")).toBeTruthy();
    expect(strip()).toBe("Ожидают 1 · В пути 1");
  });

  it("«Весь маршрут» ведёт через все точки в пути; те, что ещё на складе, — нет", async () => {
    await open(stop(1, far), stop(2, near), stop(3, { ...near, deliveryStatus: "assigned", shopGpsLat: "41.99" }));
    fireEvent.click(screen.getByText("Весь маршрут"));
    expect(openMap).toHaveBeenCalledTimes(1);
    expect((openMap as jest.Mock).mock.calls[0][0]).toMatch(/41\.4,69\.4.*41\.3111,69\.2791/);
    expect((openMap as jest.Mock).mock.calls[0][0]).not.toContain("41.99");
  });

  it("«Сначала ближайшие» переставляет точки, второе нажатие — как было", async () => {
    mockPlace.location = { latitude: 41.311, longitude: 69.279, accuracy: 10 };
    await open(stop(1, far), stop(2, near));
    press("route-nearest");
    await waitFor(() => expect(has("stop-done-2")).toBe(true));
    expect(flat(screen.getByTestId("stop-2"))).toMatch(/^1·следующаяточка/);
    fireEvent.click(screen.getByText("Весь маршрут"));
    expect((openMap as jest.Mock).mock.calls.at(-1)[0]).toMatch(/41\.3111,69\.2791.*41\.4,69\.4/);
    press("route-nearest");
    await waitFor(() => expect(has("stop-done-1")).toBe(true));
  });

  it("место не нашлось — сказано, порядок прежний", async () => {
    await open(stop(1, far), stop(2, near));
    press("route-nearest");
    await waitFor(() => expect(toast()).toMatch(/Не нашли, где вы/));
    expect(has("stop-done-1")).toBe(true);
  });
});

it("пока отметка уходит, занята только её точка; второе касание не считается", async () => {
  const answers: (() => void)[] = [];
  apiMock.markOutForDelivery.mockImplementation(() => new Promise<void>(done => { answers.push(done); }));
  await open(...assigned(1, 2));
  const first = screen.getByTestId("stop-take-1");
  // Оба касания в одном кадре: кнопка ещё не успела погаснуть.
  act(() => { first.click(); first.click(); });
  await waitFor(() => expect(apiMock.markOutForDelivery.mock.calls).toEqual([[1]]));
  // Второе касание не сделало второй отметки и не соврало «связь слабая».
  expect(marks()).toHaveLength(1);
  expect(toast()).toBe("");
  press("stop-2");
  press("stop-take-2");
  await waitFor(() => expect(apiMock.markOutForDelivery.mock.calls).toEqual([[1], [2]]));
  // Зависший запрос держал бы очередь и дальше, в соседних проверках.
  await act(async () => { answers.forEach(done => done()); });
  await waitFor(() => expect(strip()).toBe("Ожидают 0 · В пути 2"));
});

describe("«Не доставлено»", () => {
  it("без причины не уходит; причина доходит до сервера", async () => {
    await open(stop(1));
    fireEvent.click(screen.getByLabelText("Не доставлено"));
    expect((await screen.findByTestId("fail-hint")).textContent).toBe("Выберите причину — её увидит офис");
    press("fail-confirm");
    await settle(5);
    expect(marks()).toEqual([]);
    press("fail-0");
    press("fail-confirm");
    await waitFor(() => expect(apiMock.markFailed).toHaveBeenCalledWith(1, "Магазин закрыт", expect.any(String)));
  });

  it("своя причина — не пустая и не длиннее, чем принимает сервер", async () => {
    await open(stop(1));
    fireEvent.click(screen.getByLabelText("Не доставлено"));
    fireEvent.click(await screen.findByTestId("fail-other"));
    press("fail-confirm");
    await settle(5);
    expect(marks()).toEqual([]);
    const field = screen.getByTestId("fail-text") as HTMLInputElement;
    expect(field.maxLength).toBe(FAIL_REASON_MAX);
    fireEvent.change(field, { target: { value: "  Хозяин уехал " } });
    press("fail-confirm");
    await waitFor(() => expect(apiMock.markFailed).toHaveBeenCalledWith(1, "Хозяин уехал", expect.any(String)));
  });

  it("причина прошлой точки к следующей не прилипает", async () => {
    await open(stop(1), stop(2));
    fireEvent.click(screen.getByLabelText("Не доставлено"));
    fireEvent.click(await screen.findByText("Нет денег"));
    fireEvent.click(screen.getAllByLabelText("Закрыть").at(-1)!);
    await settle(400);
    press("stop-2");
    fireEvent.click(screen.getByLabelText("Не доставлено"));
    await screen.findByText("ORD-2 · Лавка 2");
    press("fail-confirm");
    await settle(5);
    expect(marks()).toEqual([]);
  });
});

describe("«Выехал по всем»", () => {
  it("все точки сразу «в пути», уходят по одной и по порядку, сообщение одно", async () => {
    const answers: (() => void)[] = [];
    apiMock.markOutForDelivery.mockImplementation(() => new Promise<void>(done => { answers.push(done); }));
    await open(...assigned(1, 2, 3));
    fireEvent.click(screen.getByText("Выехал по всем (3)"));
    expect(question()).toContain("3 точки перейдут «в путь»");
    await choose("Выехал");
    await waitFor(() => expect(strip()).toBe("Ожидают 0 · В пути 3"));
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
    press("take-all");
    await choose("Выехал");
    await waitFor(() => expect(strip()).toBe("Ожидают 0 · В пути 2"));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(marks().map(m => m.synced)).toEqual([false, false]);
  });

  it("одна точка — кнопки нет: рядом та же самая", async () => {
    await open(...assigned(1));
    expect(has("take-all")).toBe(false);
    expect(has("stop-take-1")).toBe(true);
  });
});

describe("отметка, о которой сервер ещё не знает", () => {
  it("видна отдельно и без кнопок: вторая ушла бы следом", async () => {
    apiMock.markFailed.mockRejectedValue(offline());
    await open(stop(1));
    await failWith();
    expect(await screen.findByText("Ждут отправки")).toBeTruthy();
    expect(flat(screen.getByTestId("marked-1"))).toMatch(/^Лавка1Недоставлено·ORD-1Записанонателефоне/);
    expect(has("stop-1")).toBe(false);
    expect(toast()).toBe("Нет связи — отметка сохранена и уйдёт сама");
  });

  it("принятая не возвращается «в путь», хотя список ещё прежний", async () => {
    await open(stop(1), stop(2));
    press("stop-2");
    await failWith();
    await waitFor(() => expect(has("stop-2")).toBe(false));
    expect(has("marked-2")).toBe(false);
    expect(has("stop-done-1")).toBe(true);
    expect(strip()).toBe("Ожидают 0 · В пути 1");
  });

  it("«выехал» без связи не мешает сдать заказ", async () => {
    apiMock.markOutForDelivery.mockRejectedValue(offline());
    await open(...assigned(1));
    press("stop-take-1");
    expect(await screen.findByTestId("stop-done-1")).toBeTruthy();
    expect(strip()).toBe("Ожидают 0 · В пути 1");
  });
});

describe("сервер отказал", () => {
  /** Записана прежней сборкой: такие ещё лежат на телефонах. */
  const refused = () => useOfflineStore.setState({ deliveryActions: [{
    id: "m1", action: { type: "markDelivered", orderId: 1 }, createdAt: "2026-12-24T05:00:00.000Z", synced: false, ownerId: 1, status: "failed", retryable: false, error: "Заказ уже отменён",
  }] });

  it("отказ на глазах — окном с причиной; в очереди ничего не остаётся, список перечитан", async () => {
    apiMock.markFailed.mockRejectedValue(refusal("Заказ уже отменён"));
    await open(stop(1));
    apiMock.listMyDeliveries.mockResolvedValue([]);
    await failWith();
    await waitFor(() => expect(question()).toBe("Отметка не принята Заказ уже отменён"));
    expect(marks()).toEqual([]);
    expect(await screen.findByText("Нет заказов на доставку")).toBeTruthy();
  });

  it("отказ, пришедший позже, — строкой с причиной; «Повторить» отправляет снова", async () => {
    refused();
    await open(stop(1));
    expect(flat(screen.getByTestId("marked-1"))).toContain("Доставлено·ORD-1");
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
    expect(await screen.findByTestId("stop-done-1")).toBeTruthy();
  });
});

describe("рейс без связи", () => {
  it("открывается и после того, как телефон закрыл приложение", async () => {
    const before = await open(stop(1), stop(2));
    await settle(30);
    before.unmount();
    apiMock.listMyDeliveries.mockRejectedValue(offline());
    showScreen(<Deliveries />);
    expect(await screen.findByTestId("stop-1")).toBeTruthy();
    expect(has("stop-2")).toBe(true);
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
    expect(has("stop-1")).toBe(false);
  });

  it("сменщик чужой рейс не видит", async () => {
    (await open(stop(1))).unmount();
    await settle(30);
    signIn("courier", { id: 2 });
    apiMock.listMyDeliveries.mockRejectedValue(offline());
    showScreen(<Deliveries />);
    expect(await screen.findByText("Не удалось загрузить доставки")).toBeTruthy();
    expect(has("stop-1")).toBe(false);
  });
});

describe("итоги месяца", () => {
  const month = (over: object = {}) => ({ delivered: 42, failed: 0, successRate: 100, workDays: 18, cashCollected: "0", ...over });

  it("под рейсом: первая точка видна сразу; рядом — зарплата", async () => {
    apiMock.getCourierKpi.mockResolvedValue(month());
    await open(stop(1));
    expect(apiMock.getCourierKpi).toHaveBeenCalledWith("month");
    const page = document.body.textContent ?? "";
    expect(page.indexOf("ORD-1")).toBeGreaterThan(-1);
    expect(page.indexOf("ORD-1")).toBeLessThan(page.indexOf("Итоги месяца"));
    fireEvent.click(screen.getByText("Зарплата"));
    expect(mockRouter.push).toHaveBeenCalledWith("/salary");
  });

  it("месяц без доставок — прочерк, а не ноль процентов; сбой показателей экран не трогает", async () => {
    apiMock.getCourierKpi.mockResolvedValue(month({ delivered: 0, successRate: 0 }));
    const view = await open(stop(1));
    expect(await screen.findByText("—")).toBeTruthy();
    view.unmount();
    apiMock.getCourierKpi.mockRejectedValue(new Error("500"));
    await open(stop(1));
    expect(has("stop-1")).toBe(true);
    expect(has("month-totals")).toBe(false);
  });
});
