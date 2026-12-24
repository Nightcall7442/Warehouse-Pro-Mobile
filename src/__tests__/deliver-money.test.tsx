/**
 * Сдача заказа (app/order/deliver): что видит курьер и что уходит на сервер.
 *
 *   · при предоплате «вся сумма» — это остаток;
 *   · «взяли, деньги потом» записывается, и день выбирают из разрешённых;
 *   · дробное количество возврата вводится по знаку, больше заказанного — нет;
 *   · набранное до смены ответа с другим ответом не уходит;
 *   · без связи экран открывается из рейса, а отметка ложится на телефон;
 *   · закрывается только то, что сохранено.
 * Сами правила — в handover.
 */
const mockRouter = { back: jest.fn(), push: jest.fn() };
let mockParams: { id: string; back?: string } = { id: "5" };
jest.mock("expo-router", () => ({ useLocalSearchParams: () => mockParams, useRouter: () => mockRouter, useFocusEffect: jest.fn() }));
jest.mock("../api", () => ({ API_BASE: "https://test.local", getOrderById: jest.fn(), completeDelivery: jest.fn(), listMyDeliveries: jest.fn() }));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../hooks/useToday", () => ({ useToday: () => "2026-12-24" }));

import React from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { usePreventRemove } from "expo-router/react-navigation";
import Deliver from "../../app/order/deliver";
import * as api from "../api";
import { dueNow, keptAfterReturn } from "../lib/order-money";
import { useOfflineStore } from "../store/offline";
import { useToastStore } from "../store/toast";
import { flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const mock = api as unknown as Record<string, jest.Mock>;
const guard = usePreventRemove as jest.Mock;
const ITEM = { id: 71, productId: 7, productName: "Сыр", quantity: "10.00", unitPrice: "100.00", unit: "kg" };
const ORDER = {
  id: 5, orderNumber: "ORD-5", status: "shipped", total: "900.00", subtotal: "1000.00", discount: "100.00", paidTotal: "0.00",
  shop: { id: 1, name: "Альфа" }, items: [{ ...ITEM, subtotal: "1000.00" }],
};
/** Тот же заказ строкой рейса. */
const STOP = { ...ORDER, shop: undefined, shopName: "Альфа", deliveryStatus: "out_for_delivery", graceDays: 14, items: [ITEM] };
const offline = () => new Error("Network Error");
const refusal = (text: string) => Object.assign(new Error(text), { serverRejected: true, forHumans: true });
const toast = () => useToastStore.getState().toast?.message ?? "";
const marks = () => useOfflineStore.getState().deliveryActions;

let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockParams = { id: "5" };
  signIn("courier");
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  useToastStore.setState({ toast: null });
  mock.getOrderById.mockReset().mockResolvedValue(ORDER);
  mock.listMyDeliveries.mockReset().mockResolvedValue([STOP]);
  mock.completeDelivery.mockReset().mockResolvedValue({ success: true, result: "paid" });
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => alert.mockRestore());

const open = async (over: object = {}, stop: object = {}) => {
  mock.getOrderById.mockResolvedValue({ ...ORDER, ...over });
  mock.listMyDeliveries.mockResolvedValue([{ ...STOP, ...stop }]);
  const view = showScreen(<Deliver />);
  await screen.findByText(/ORD-5/);
  await settle(5);
  return view;
};
const pick = (...ids: string[]) => ids.forEach(id => fireEvent.click(screen.getByTestId(id)));
const type = (id: string, value: string) => fireEvent.change(screen.getByTestId(id), { target: { value } });
const value = (id: string) => (screen.getByTestId(id) as HTMLInputElement).value;
const text = (id: string) => flat(screen.getByTestId(id));
const windowText = () => (alert.mock.calls.at(-1)?.slice(0, 2) ?? []).join(" · ").replace(/\s/g, " ");
/** Завершить и вернуть то, что ушло на сервер. */
const submit = async () => {
  pick("deliver-send");
  await waitFor(() => expect(mock.completeDelivery).toHaveBeenCalled());
  return mock.completeDelivery.mock.calls.at(-1)![0];
};

describe("что уходит на сервер", () => {
  it("«Вся сумма» при предоплате — остаток", async () => {
    await open({ paidTotal: "300.00" });
    expect(text("deliver-prepaid")).toBe("Всего900,оплаченораньше300");
    pick("given-full");
    expect(text("deliver-outcome")).toMatch(/^Взяли600/);
    expect(await submit()).toMatchObject({ orderId: 5, result: "paid", paidAmount: "600", paymentMethod: "cash" });
  });

  it("без предоплаты и со старым сервером — вся сумма", async () => {
    await open({ paidTotal: undefined });
    expect(screen.queryByTestId("deliver-prepaid")).toBeNull();
    pick("given-full");
    expect(await submit()).toMatchObject({ paidAmount: "900" });
  });

  it("«1.500.000» — полтора миллиона, а не ноль; остаток виден до нажатия", async () => {
    await open({ total: "2000000.00", subtotal: "2000000.00", discount: "0" });
    pick("given-other");
    type("deliver-sum", "1.500.000");
    expect(text("deliver-outcome")).toMatch(/^Взяли1500000\D+Вдолг500000/);
    expect(await submit()).toMatchObject({ result: "partial_paid", paidAmount: "1500000" });
  });

  it("взяли, деньги потом — весь заказ в долг до выбранного дня", async () => {
    await open();
    pick("given-none", "deliver-due-2026-12-31");
    expect(text("deliver-outcome")).toMatch(/^Вдолгдо31декабря900/);
    expect(await submit()).toMatchObject({ result: "partial_paid", paidAmount: "0", debtDueDate: "2026-12-31" });
  });

  it("дробный возврат вводится по знаку; больше заказанного поле не принимает", async () => {
    await open();
    pick("taken-part");
    type("return-qty-71", "2,");
    expect(value("return-qty-71")).toBe("2,");
    type("return-qty-71", "2,5");
    expect(value("return-qty-71")).toBe("2,5");
    // Осталось 7,5 × 100 минус 10 % скидки.
    expect(text("given-full")).toBe("Всясумма675");
    pick("given-full");
    expect(await submit()).toMatchObject({ result: "partial_returned", paidAmount: "675", returnedItems: [{ itemId: 71, returnedQty: 2.5 }] });
  });

  it("больше заказанного не вернуть, меньше нуля — тоже", async () => {
    await open();
    pick("taken-part");
    type("return-qty-71", "25");
    expect(value("return-qty-71")).toBe("10");
    pick("return-minus-71");
    expect(value("return-qty-71")).toBe("9");
    pick("return-plus-71", "return-plus-71");
    expect(value("return-qty-71")).toBe("10");
    type("return-qty-71", "0,5");
    pick("return-minus-71", "return-minus-71");
    expect(value("return-qty-71")).toBe("0");
    type("return-qty-71", "две");
    expect(value("return-qty-71")).toBe("0");
  });

  it("частичный возврат — вместе с деньгами, причиной и сроком на остаток", async () => {
    await open();
    pick("taken-part", "reason-damaged");
    type("return-qty-71", "5");
    pick("given-other");
    type("deliver-sum", "200");
    pick("deliver-due-2026-12-27");
    type("deliver-notes", " Две мятые ");
    expect(await submit()).toMatchObject({ result: "partial_returned", paidAmount: "200", debtDueDate: "2026-12-27", returnReason: "damaged", notes: "Две мятые" });
  });

  it("с полным возвратом не уходят ни деньги, ни срок, а с оплатой — причина возврата", async () => {
    mock.completeDelivery.mockRejectedValue(refusal("Заказ уже закрыт"));
    await open();
    pick("given-none", "deliver-due-2026-12-31", "taken-none", "reason-changed_mind");
    expect(screen.queryByTestId("given")).toBeNull();
    expect(text("deliver-outcome")).toBe("Вернуливсё—товаредетнасклад");
    const back = await submit();
    expect(back).toMatchObject({ result: "returned", returnReason: "changed_mind" });
    expect([back.debtDueDate, back.paidAmount, back.returnedItems]).toEqual([undefined, undefined, undefined]);
    await waitFor(() => expect(windowText()).toMatch(/Заказ уже закрыт/));
    pick("taken-all", "given-full");
    await waitFor(() => expect(screen.getByTestId("deliver-send").getAttribute("aria-disabled")).not.toBe("true"));
    pick("deliver-send");
    await waitFor(() => expect(mock.completeDelivery).toHaveBeenCalledTimes(2));
    expect(mock.completeDelivery.mock.calls[1][0]).toMatchObject({ result: "paid", paidAmount: "900" });
    expect(mock.completeDelivery.mock.calls[1][0].returnReason).toBeUndefined();
  });

  it("способ — тот, о котором договорились, пока не сказали другой", async () => {
    await open({ paymentMethod: "transfer" });
    pick("given-full");
    expect(await submit()).toMatchObject({ paymentMethod: "transfer" });
  });

  it("отдали картой — уходит карта", async () => {
    await open({ paymentMethod: "transfer" });
    pick("given-full");
    fireEvent.click(screen.getByText("Карта"));
    expect(await submit()).toMatchObject({ paymentMethod: "card" });
  });

  it("оплаченный заказ: о деньгах не спрашивают, осталось завершить", async () => {
    await open({ paidTotal: "900.00" });
    expect(screen.queryByTestId("given")).toBeNull();
    expect(screen.getByText("Оплачен — денег не брать")).toBeTruthy();
    expect(text("deliver-outcome")).toBe("Денегнеберём:заказоплачен");
    expect(await submit()).toMatchObject({ result: "paid", paidAmount: "0" });
  });
});

describe("проверяется до отправки: без связи отказ пришёл бы слишком поздно", () => {
  const blocked = async (why: string | RegExp) => {
    expect(screen.getByTestId("deliver-blocked").textContent).toMatch(why);
    pick("deliver-send");
    await settle(5);
    expect(mock.completeDelivery).not.toHaveBeenCalled();
    expect(marks()).toEqual([]);
  };

  it("не сказано, сколько отдали, — за курьера не решаем", async () => {
    await open();
    await blocked("Отметьте, сколько отдали");
  });

  it.each([["пятьсот", /«пятьсот» не читается/], ["9000", /Больше, чем осталось взять/], ["", /Напишите, сколько отдали/]])("сумма «%s»", async (raw, why) => {
    await open();
    pick("given-other");
    type("deliver-sum", raw);
    await blocked(why);
  });

  it("«Вернули часть» без товара", async () => {
    await open();
    pick("given-full", "taken-part");
    await blocked("Отметьте, что вернули");
  });

  it("срок — только из разрешённых дней: дальше отсрочки магазина не предлагаем", async () => {
    await open({}, { graceDays: 3 });
    expect(screen.queryByTestId("deliver-due")).toBeNull();
    pick("given-none");
    expect(Array.from(screen.getByTestId("deliver-due").children).map(el => el.textContent)).toEqual(["Сегодня", "Завтра", "Сб 26", "Вс 27"]);
    expect(screen.getByText("Отсрочка магазина — 3 дня. Дольше может назначить офис.")).toBeTruthy();
  });

  it("срок спрашивают, когда ясно, что остаток будет", async () => {
    await open();
    pick("given-other");
    expect(screen.queryByTestId("deliver-due")).toBeNull();
    type("deliver-sum", "100");
    expect(screen.getByTestId("deliver-due")).toBeTruthy();
    type("deliver-sum", "900");
    expect(screen.queryByTestId("deliver-due")).toBeNull();
  });
});

describe("товар", () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ ...ITEM, id: 80 + i, productName: `Товар ${i + 1}`, subtotal: "1000.00" }));

  it("состав виден при любом ответе: курьер сверяет, что везёт", async () => {
    await open();
    expect(text("deliver-items")).toMatch(/Сыр100\D+10кг$/);
    pick("taken-none");
    expect(text("deliver-items")).toMatch(/10кгвернули10$/);
    pick("taken-part");
    expect(text("deliver-items")).toMatch(/Сыр100\D+10кгВернули/);
  });

  it("длинный заказ не отодвигает деньги, а для возврата раскрыт весь", async () => {
    await open({ items: many });
    expect(screen.queryByTestId("deliver-item-84")).toBeNull();
    fireEvent.click(screen.getByText("Ещё 5 товаров"));
    expect(screen.getByTestId("deliver-item-88")).toBeTruthy();
    expect(screen.queryByTestId("deliver-items-more")).toBeNull();
  });

  it("«Вернули часть» на длинном заказе показывает все строки сразу", async () => {
    await open({ items: many });
    pick("taken-part");
    expect(screen.getByTestId("return-qty-88")).toBeTruthy();
  });

  it("из рейса по «Возврат» — сразу «вернули часть», и уйти можно без вопроса", async () => {
    mockParams = { id: "5", back: "1" };
    await open();
    expect(screen.getByTestId("return-qty-71")).toBeTruthy();
    expect(guard.mock.calls.at(-1)[0]).toBe(false);
  });
});

describe("без связи", () => {
  it("открывается из рейса, отметка ложится на телефон, экран закрывается", async () => {
    mock.getOrderById.mockRejectedValue(offline());
    mock.completeDelivery.mockRejectedValue(offline());
    showScreen(<Deliver />);
    expect(await screen.findByText("Альфа · ORD-5")).toBeTruthy();
    expect(await screen.findByTestId("stale-note")).toBeTruthy();
    pick("taken-part");
    type("return-qty-71", "4");
    pick("given-full", "deliver-send");
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(toast()).toBe("Нет связи — отметка сохранена и уйдёт сама");
    expect(marks()).toMatchObject([{ synced: false, ownerId: 1, orderNumber: "ORD-5", shopName: "Альфа", action: { input: { orderId: 5, result: "partial_returned", paidAmount: "540", returnedItems: [{ itemId: 71, returnedQty: 4 }] } } }]);
  });

  it("ни заказа, ни рейса — честный сбой с «Повторить»", async () => {
    mock.getOrderById.mockRejectedValue(offline());
    mock.listMyDeliveries.mockRejectedValue(offline());
    showScreen(<Deliver />);
    expect(await screen.findByText("Не удалось загрузить заказ")).toBeTruthy();
    mock.getOrderById.mockResolvedValue(ORDER);
    fireEvent.click(screen.getByText("Повторить"));
    expect(await screen.findByText(/ORD-5/)).toBeTruthy();
  });

  it("рейс от сервера прежней версии — без состава: по нему заказ не сдают", async () => {
    mock.getOrderById.mockRejectedValue(offline());
    mock.listMyDeliveries.mockResolvedValue([{ ...STOP, items: undefined, subtotal: undefined }]);
    showScreen(<Deliver />);
    expect(await screen.findByText("Не удалось загрузить заказ")).toBeTruthy();
  });
});

describe("закрывается только сохранённое", () => {
  it.each([
    ["забрали всё", ["given-full"], "Доставлено!"],
    ["вернули всё", ["taken-none"], "Записано: вернули всё"],
    ["вернули часть", ["taken-part", "return-plus-71", "given-full"], "Доставлено, часть вернули"],
  ])("%s — сказано чем закончилось, экран закрыт", async (_name, steps, said) => {
    await open();
    pick(...steps);
    await submit();
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(toast()).toBe(said);
    // Лишних вопросов нет: что запишется, видно над кнопкой до нажатия.
    expect(alert).not.toHaveBeenCalled();
  });

  it("сервер отказал — его словами, набранное на месте, в очереди пусто", async () => {
    mock.completeDelivery.mockRejectedValue(refusal("Заказ не найден или не назначен на вас"));
    await open();
    pick("given-other");
    type("deliver-sum", "100");
    await submit();
    await waitFor(() => expect(windowText()).toBe("Отметка не принята · Заказ не найден или не назначен на вас"));
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(value("deliver-sum")).toBe("100");
    expect(marks()).toEqual([]);
  });

  it("не легло на телефон и не ушло — сказано прямо, экран открыт", async () => {
    mock.completeDelivery.mockRejectedValue(offline());
    await open();
    pick("given-full");
    const setItem = AsyncStorage.setItem;
    AsyncStorage.setItem = jest.fn(async () => { throw new Error("disk full"); });
    try {
      pick("deliver-send");
      await waitFor(() => expect(windowText()).toMatch(/НЕ сохранена/));
    } finally { AsyncStorage.setItem = setItem; }
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("два касания — одна отметка", async () => {
    let done = () => {};
    mock.completeDelivery.mockImplementation(() => new Promise(resolve => { done = () => resolve({ success: true }); }));
    await open();
    pick("given-full");
    pick("deliver-send", "deliver-send");
    await waitFor(() => expect(mock.completeDelivery).toHaveBeenCalledTimes(1));
    expect(marks()).toHaveLength(1);
    done();
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
  });

  it("сказанное не пропадает от случайного «назад»; нетронутая страница уходит без вопроса", async () => {
    await open();
    expect(guard.mock.calls.at(-1)[0]).toBe(false);
    pick("given-full");
    expect(guard.mock.calls.at(-1)[0]).toBe(true);
  });

  it.each(["delivered", "cancelled", "returned"])("заказ в состоянии «%s» сдавать не дают", async status => {
    await open({ status });
    expect(screen.getByText("Заказ уже закрыт")).toBeTruthy();
    expect(screen.queryByTestId("deliver-send")).toBeNull();
  });
});

describe("сумма за оставшееся — как на сервере", () => {
  it("скидка — процентом", () => {
    expect(keptAfterReturn(ORDER, { 71: "5" })).toBe(450);
    expect(keptAfterReturn(ORDER, {})).toBe(900);
    expect(keptAfterReturn(ORDER, { 71: "10" })).toBe(0);
  });
  it("остаток не бывает меньше нуля и держит тийины", () => {
    expect(dueNow(900, "1000")).toBe(0);
    expect(dueNow(0.3, "0.1")).toBe(0.2);
  });
});
