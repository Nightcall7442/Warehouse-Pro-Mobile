/**
 * Сдача заказа (app/order/deliver): что уходит на сервер и что видит курьер.
 *
 *   · «Оплачен полностью» при предоплате шлёт остаток, а не всю сумму;
 *   · после частичного возврата скидка заказа остаётся процентом;
 *   · дробное количество возврата вводится по знаку, больше заказанного — нет;
 *   · срок долга и причина, набранные до смены исхода, с другим исходом не уходят;
 *   · без связи экран открывается из рейса, а отметка ложится на телефон;
 *   · закрывается только то, что сохранено.
 */
const mockRouter = { back: jest.fn(), push: jest.fn() };
jest.mock("expo-router", () => ({ useLocalSearchParams: () => ({ id: "5" }), useRouter: () => mockRouter, useFocusEffect: jest.fn() }));
jest.mock("../api", () => ({ API_BASE: "https://test.local", getOrderById: jest.fn(), completeDelivery: jest.fn(), listMyDeliveries: jest.fn() }));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));

import React from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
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
  signIn("courier");
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  useToastStore.setState({ toast: null });
  mock.getOrderById.mockReset().mockResolvedValue(ORDER);
  mock.listMyDeliveries.mockReset().mockResolvedValue([STOP]);
  mock.completeDelivery.mockReset().mockResolvedValue({ success: true, result: "paid" });
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => alert.mockRestore());

const open = async (over: object = {}) => {
  mock.getOrderById.mockResolvedValue({ ...ORDER, ...over });
  const view = showScreen(<Deliver />);
  await screen.findByText(/ORD-5/);
  await settle(5);
  return view;
};
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const pick = (outcome: string) => fireEvent.click(screen.getByText(outcome));
const press = () => fireEvent.click(screen.getByText("ЗАВЕРШИТЬ ДОСТАВКУ"));
const windowText = () => (alert.mock.calls.at(-1)?.slice(0, 2) ?? []).join(" · ").replace(/\s/g, " ");
const agree = async () => {
  const buttons = alert.mock.calls.at(-1)?.[2] as { text: string; onPress?: () => void }[];
  await act(async () => { buttons.find(b => b.text === "Подтвердить")?.onPress?.(); });
};
/** Нажать «Завершить» и подтвердить; вернуть то, что ушло на сервер. */
const submit = async () => {
  press();
  await agree();
  await waitFor(() => expect(mock.completeDelivery).toHaveBeenCalled());
  return mock.completeDelivery.mock.calls.at(-1)![0];
};

describe("что уходит на сервер", () => {
  it("«Оплачен полностью» при предоплате — остаток", async () => {
    await open({ paidTotal: "300.00" });
    expect(screen.getByTestId("deliver-prepaid").textContent).toContain("300");
    expect(await submit()).toMatchObject({ result: "paid", paidAmount: "600" });
  });

  it("без предоплаты и со старым сервером — вся сумма", async () => {
    await open({ paidTotal: undefined });
    expect(screen.queryByTestId("deliver-prepaid")).toBeNull();
    expect(await submit()).toMatchObject({ paidAmount: "900" });
  });

  it("частичная оплата с точками в сумме — полтора миллиона, а не ноль", async () => {
    await open({ total: "2000000.00", subtotal: "2000000.00", discount: "0" });
    pick("Частично оплачен");
    type(screen.getByTestId("deliver-paid"), "1.500.000");
    expect(flat(document.body)).toContain("Долг:500000");
    expect(await submit()).toMatchObject({ result: "partial_paid", paidAmount: "1500000" });
  });

  it("дробный возврат вводится по знаку; больше заказанного поле не принимает", async () => {
    await open();
    pick("Частичный возврат");
    const field = () => screen.getByTestId("return-qty-71") as HTMLInputElement;
    type(field(), "2,");
    expect(field().value).toBe("2,");
    type(field(), "2,5");
    expect(field().value).toBe("2,5");
    // Осталось 7,5 × 100 минус 10 % скидки.
    expect(screen.getByText(/за оставшееся 675/)).toBeTruthy();
    expect(await submit()).toMatchObject({ result: "partial_returned", paidAmount: "0", returnedItems: [{ itemId: 71, returnedQty: 2.5 }] });
    type(field(), "25");
    expect(field().value).toBe("10");
    fireEvent.click(screen.getByLabelText("Меньше"));
    expect(field().value).toBe("9");
  });

  it("частичный возврат — вместе с деньгами и сроком на остаток", async () => {
    await open();
    pick("Частичный возврат");
    pick("Товар испорчен");
    type(screen.getByTestId("return-qty-71"), "5");
    type(screen.getByTestId("deliver-paid"), "200");
    const due = new Date(Date.now() + 3 * 86_400_000);
    const [y, m, d] = [due.getFullYear(), String(due.getMonth() + 1).padStart(2, "0"), String(due.getDate()).padStart(2, "0")];
    type(screen.getByTestId("deliver-due"), `${d}.${m}.${y}`);
    expect(await submit()).toMatchObject({ paidAmount: "200", debtDueDate: `${y}-${m}-${d}`, returnReason: "damaged" });
  });

  it("срок долга с полным возвратом не уходит, причина возврата — с оплатой", async () => {
    await open();
    pick("Частично оплачен");
    type(screen.getByTestId("deliver-due"), "15.09.2027");
    pick("Возврат");
    pick("Передумал");
    const back = await submit();
    expect(back).toMatchObject({ result: "returned", returnReason: "changed_mind" });
    expect(back.debtDueDate).toBeUndefined();
    expect(back.paidAmount).toBeUndefined();
    pick("100% оплачен");
    expect((await submit()).returnReason).toBeUndefined();
  });
});

describe("проверяется до отправки: без связи отказ пришёл бы слишком поздно", () => {
  it.each([["пятьсот", /«пятьсот» не читается/], ["900", /меньше итого/], ["", /Укажите сумму оплаты/]])("сумма «%s»", async (raw, why) => {
    await open();
    pick("Частично оплачен");
    type(screen.getByTestId("deliver-paid"), raw);
    press();
    expect(windowText()).toMatch(why);
    expect(marks()).toEqual([]);
  });

  it("срок в прошлом и дальше отсрочки магазина", async () => {
    await open();
    pick("Частично оплачен");
    type(screen.getByTestId("deliver-paid"), "100");
    type(screen.getByTestId("deliver-due"), "01.01.2020");
    press();
    expect(windowText()).toMatch(/уже прошло/);
    type(screen.getByTestId("deliver-due"), "01.01.2099");
    press();
    expect(windowText()).toMatch(/отсрочка магазина 14 дней/);
    expect(marks()).toEqual([]);
  });
});

it("состав виден при любом исходе: курьер сверяет, что везёт", async () => {
  await open();
  for (const outcome of ["100% оплачен", "Частично оплачен", "Возврат", "Частичный возврат"]) {
    pick(outcome);
    expect(flat(screen.getByTestId("deliver-items"))).toContain("Сыр×10кг");
  }
});

describe("без связи", () => {
  it("открывается из рейса, отметка ложится на телефон, экран закрывается", async () => {
    mock.getOrderById.mockRejectedValue(offline());
    mock.completeDelivery.mockRejectedValue(offline());
    showScreen(<Deliver />);
    expect(await screen.findByText(/ORD-5/)).toBeTruthy();
    expect(screen.getByText(/Альфа/)).toBeTruthy();
    pick("Частичный возврат");
    type(screen.getByTestId("return-qty-71"), "4");
    press();
    await agree();
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(toast()).toBe("Нет связи — отметка сохранена и уйдёт сама");
    expect(marks()).toMatchObject([{ synced: false, ownerId: 1, orderNumber: "ORD-5", shopName: "Альфа", action: { input: { orderId: 5, result: "partial_returned", returnedItems: [{ itemId: 71, returnedQty: 4 }] } } }]);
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
  it("принято — сказано чем закончилось, экран закрыт", async () => {
    await open();
    await submit();
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(toast()).toBe("Доставка: 100% оплачен");
  });

  it("сервер отказал — его словами, форма на месте, в очереди пусто", async () => {
    mock.completeDelivery.mockRejectedValue(refusal("Заказ не найден или не назначен на вас"));
    await open();
    pick("Частично оплачен");
    type(screen.getByTestId("deliver-paid"), "100");
    await submit();
    await waitFor(() => expect(windowText()).toBe("Отметка не принята · Заказ не найден или не назначен на вас"));
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect((screen.getByTestId("deliver-paid") as HTMLInputElement).value).toBe("100");
    expect(marks()).toEqual([]);
  });

  it("не легло на телефон и не ушло — сказано прямо, экран открыт", async () => {
    mock.completeDelivery.mockRejectedValue(offline());
    await open();
    const setItem = AsyncStorage.setItem;
    AsyncStorage.setItem = jest.fn(async () => { throw new Error("disk full"); });
    try {
      press();
      await agree();
      await waitFor(() => expect(windowText()).toMatch(/НЕ сохранена/));
    } finally { AsyncStorage.setItem = setItem; }
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("набранное не пропадает от случайного «назад»; пустая форма уходит без вопроса", async () => {
    await open();
    expect(guard.mock.calls.at(-1)[0]).toBe(false);
    pick("Возврат");
    expect(guard.mock.calls.at(-1)[0]).toBe(false);
    pick("Передумал");
    expect(guard.mock.calls.at(-1)[0]).toBe(true);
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
