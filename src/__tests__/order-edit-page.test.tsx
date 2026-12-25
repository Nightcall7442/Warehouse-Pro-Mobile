/**
 * Правка заказа — страницей поверх карточки.
 *
 * Набранная точка исчезала на лету, и 2,5 кг молча становились 2 кг; скидку и
 * примечание нельзя было убрать вовсе; каждая вкладка окна сохранялась своей
 * кнопкой и закрывала его вместе с несохранённым на соседней.
 *
 * Нарочные поломки: слать скидку, когда её не трогали, — падает «примечание
 * уходит одно»; слать пустую скидку вместо нуля — «стёртая скидка снимается»;
 * не прибавлять к остатку отложенное под этот заказ — «остаток»; закрыть
 * страницу на отказе — «отказ оставляет набранное»; послать прошедшее второй
 * раз — там же; взять свежий заказ вместо того, каким он был при открытии, —
 * «правку коллеги».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ id: "7" }),
  useFocusEffect: (cb: () => void | (() => void)) => { const { useEffect } = require("react"); useEffect(() => cb(), [cb]); },
}));
const mockNav = { dispatch: jest.fn(), setOptions: jest.fn() };
jest.mock("expo-router/react-navigation", () => ({ useNavigation: () => mockNav, usePreventRemove: jest.fn() }));
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), performAndroidHapticsAsync: jest.fn(async () => {}), AndroidHaptics: {},
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" }, NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
}));
jest.mock("../api", () => {
  const fns: Record<string, jest.Mock> = {};
  return new Proxy(fns, { get(target, name: string) { if (name === "__esModule") return true; return (target[name] ??= jest.fn(async () => [])); } });
});

import React from "react";
import { Alert, BackHandler, Platform } from "react-native";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePreventRemove } from "expo-router/react-navigation";
import OrderDetailScreen from "../../app/order/[id]";
import { answer, flat, settle, signIn, typeAmount } from "../__mocks__/screen-doubles";
import { keyboardAway, tapField, typingIn, watchKeyboard } from "../__mocks__/typing-double";
import { useLangStore } from "../i18n";
import { useToastStore } from "../store/toast";

const api = require("../api") as Record<string, jest.Mock>;
const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const refusal = (text: string) => Object.assign(new Error(text), { serverRejected: true, forHumans: true });
const TEA = { id: 11, productId: 3, productName: "Чай", quantity: "2.00", unitPrice: "500000.00", subtotal: "1000000.00", unit: "kg" };
const MILK = { id: 12, productId: 4, productName: "Молоко", quantity: "1.00", unitPrice: "9000.00", subtotal: "9000.00", unit: "pcs" };
/** Каталог магазина: чай уже дороже, чем был в заказе, и на складе его почти нет. */
const CATALOG = [
  { id: 3, name: "Чай", code: "T-1", unitPrice: "600000.00", available: "1.000", unit: "kg", tiers: [{ minQuantity: "3.00", price: "550000.00", priority: 0 }] },
  { id: 4, name: "Молоко", code: "M-1", unitPrice: "9000.00", available: "40.000", unit: "pcs" },
  { id: 9, name: "Кофе", code: "К-15", barcode: "4780001", unitPrice: "30000.00", available: "12.000", unit: "pcs" },
];
const order = (over: object = {}) => ({
  id: 7, orderNumber: "ЗК-7", status: "new", total: "950000.00", subtotal: "1000000.00", discount: "50000.00", createdAt: "2026-12-24T06:00:00.000Z", notes: "Вход со двора", holdReason: null,
  shop: { id: 1, name: "Барака", address: "", debt: "0" }, agent: { id: 5, name: "Рустам" }, items: [TEA], ...over,
});
const two = { items: [TEA, MILK], subtotal: "1009000.00", discount: "0.00", total: "1009000.00" };

let client: QueryClient;
/** Открыть карточку и сразу правку. */
const edit = async (role = "agent", over: object = {}) => {
  signIn(role);
  api.getOrderById.mockResolvedValue(order(over));
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><OrderDetailScreen /></QueryClientProvider>);
  await screen.findByText("Чай");
  fireEvent.click(screen.getByTestId("order-change"));
  await screen.findByTestId("order-edit");
  await settle();
};
const save = () => fireEvent.click(screen.getByTestId("order-edit-save"));
const back = () => fireEvent.click(within(screen.getByTestId("order-edit")).getByLabelText("Назад"));
const off = () => screen.getByTestId("order-edit-save").getAttribute("aria-disabled") === "true";
const line = (id: number) => flat(screen.getByTestId(`edit-line-${id}`));
const said = () => useToastStore.getState().toast?.message ?? "";
const note = () => screen.getByTestId("order-edit-note") as HTMLTextAreaElement;
const percent = () => screen.getByTestId("order-edit-discount") as HTMLInputElement;
const set = (field: Element, value: string) => fireEvent.change(field, { target: { value } });

beforeEach(() => {
  useLangStore.setState({ lang: "ru" });
  useToastStore.setState({ toast: null });
  alert.mockClear();
  for (const fn of ["getOrderById", "updateOrder", "updateOrderItems", "getProducts", "getOrderComments"]) api[fn].mockReset();
  for (const fn of ["updateOrder", "updateOrderItems"]) api[fn].mockResolvedValue({ success: true });
  api.getProducts.mockResolvedValue(CATALOG);
  api.getOrderComments.mockResolvedValue([]);
});

describe("количество", () => {
  it("набранная точка остаётся в поле, дробное уходит на сервер дробным", async () => {
    await edit();
    fireEvent.click(screen.getByTestId("line-amount-3"));
    const field = await screen.findByTestId("amount-input") as HTMLInputElement;
    set(field, "2.");
    expect(field.value).toBe("2.");
    set(field, "2,5");
    fireEvent.click(screen.getByTestId("amount-save"));
    expect(flat(screen.getByTestId("edit-total-3"))).toBe("1250000сум");
    save();
    await waitFor(() => expect(api.updateOrderItems).toHaveBeenCalledWith(7, [{ itemId: 11, quantity: 2.5 }]));
  });

  it("тысячных в базе нет: сумма и запрос — по тем же сотым, что запишутся", async () => {
    await edit();
    await typeAmount(3, "1,256");
    expect(flat(screen.getByTestId("edit-total-3"))).toBe("630000сум");
    save();
    await waitFor(() => expect(api.updateOrderItems).toHaveBeenCalledWith(7, [{ itemId: 11, quantity: 1.26 }]));
  });

  it("без правок сохранять нечего; вернул как было — тоже", async () => {
    await edit();
    expect(off()).toBe(true);
    expect(screen.queryByTestId("order-edit-total")).toBeNull();
    fireEvent.click(screen.getByTestId("line-plus-3"));
    expect(off()).toBe(false);
    expect(line(3)).toContain("Изменено·было2кг");
    fireEvent.click(screen.getByTestId("line-minus-3"));
    expect(off()).toBe(true);
    save();
    expect(api.updateOrderItems).not.toHaveBeenCalled();
  });

  it("итог — с прежней скидкой заказа: сервер держит процент и при новом составе", async () => {
    await edit();
    fireEvent.click(screen.getByTestId("line-minus-3"));
    // 500 000 и те же 5 %.
    expect(flat(screen.getByTestId("order-edit-total"))).toBe("Было950000сум475000сум");
  });

  it("цена своей строки — из заказа: ни каталог, ни ступень её не меняют", async () => {
    await edit();
    expect(line(3)).toContain("500000сумзакг");
    fireEvent.click(screen.getByTestId("line-plus-3"));
    expect(flat(screen.getByTestId("edit-total-3"))).toBe("1500000сум");
    // И в списке товаров чай стоит по цене этого заказа.
    fireEvent.click(screen.getByTestId("order-add-goods"));
    await screen.findByTestId("stepper-3");
    expect(flat(screen.getByTestId("order-adding"))).toContain("500000сум");
    expect(flat(screen.getByTestId("order-adding"))).not.toContain("600000сум");
  });

  it("остаток — вместе с отложенным под этот заказ; больше него не набрать", async () => {
    // На складе свободен килограмм, ещё два уже отложены под этот заказ: всего три.
    await edit();
    fireEvent.click(screen.getByTestId("line-plus-3"));
    expect(screen.getByTestId("line-plus-3").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(screen.getByTestId("line-amount-3"));
    set(await screen.findByTestId("amount-input"), "4");
    expect(screen.getByText(/На складе только 3 кг/)).toBeTruthy();
    expect(screen.getByTestId("amount-save").getAttribute("aria-disabled")).toBe("true");
  });

  it("каталог опоздал, а набрано лишнего — сохранить не даём и говорим, чего не хватает", async () => {
    let arrive: (list: unknown) => void = () => {};
    api.getProducts.mockReturnValue(new Promise(r => { arrive = r; }));
    await edit();
    await typeAmount(3, "10");
    expect(off()).toBe(false);
    await act(async () => { arrive(CATALOG); });
    expect(await screen.findByText("«Чай»: на складе 3, в заказе 10")).toBeTruthy();
    expect(off()).toBe(true);
  });
});

describe("убрать и вернуть", () => {
  it("убранная уходит нулём, а не пропадает из списка", async () => {
    // Неназванное сервер оставляет как было: просто не прислать строку — значит не удалить её.
    await edit("agent", two);
    fireEvent.click(screen.getByLabelText("Убрать Чай"));
    expect(line(3)).toContain("Убрано·было2кг");
    expect(flat(screen.getByTestId("order-edit-total"))).toBe("Было1009000сум9000сум");
    save();
    await waitFor(() => expect(api.updateOrderItems).toHaveBeenCalledWith(7, [{ itemId: 11, quantity: 0 }]));
  });

  it("вернул — правки как не было", async () => {
    await edit("agent", two);
    fireEvent.click(screen.getByLabelText("Убрать Чай"));
    fireEvent.click(screen.getByLabelText("Вернуть Чай"));
    expect(line(3)).not.toContain("было");
    expect(off()).toBe(true);
  });

  it("последнюю убрать нельзя: сервер пустой заказ не примет, выход — отменить его", async () => {
    await edit();
    fireEvent.click(screen.getByLabelText("Убрать Чай"));
    expect(alert.mock.calls[0][0]).toBe("Пустой заказ");
    expect(line(3)).not.toContain("Убрано");
    // И через набор нуля — тоже.
    await typeAmount(3, "0");
    expect(alert).toHaveBeenCalledTimes(2);
    expect(line(3)).not.toContain("Убрано");
  });
});

describe("добавить товар", () => {
  const goods = async () => { fireEvent.click(screen.getByTestId("order-add-goods")); await screen.findByTestId("picker-search"); };
  const done = () => fireEvent.click(screen.getByTestId("picker-done"));

  it("ищется по коду и штрих-коду, встаёт первым, уходит товаром без цены", async () => {
    await edit("agent", two);
    await goods();
    for (const words of ["к-15", "4780001", " кофе "]) {
      set(screen.getByTestId("picker-search"), words);
      await settle(250);
      expect(screen.getByTestId("add-9")).toBeTruthy();
      expect(screen.queryByTestId("stepper-4")).toBeNull();
    }
    fireEvent.click(screen.getByTestId("add-9"));
    done();
    const lines = screen.getAllByTestId(/^edit-line-/).map(l => l.getAttribute("data-testid"));
    expect(lines).toEqual(["edit-line-9", "edit-line-3", "edit-line-4"]);
    expect(line(9)).toContain("Добавлено");
    save();
    // Без unitPrice: цену новой строке назначает сервер — по магазину и прайс-листу заказа.
    await waitFor(() => expect(api.updateOrderItems).toHaveBeenCalledWith(7, [{ productId: 9, quantity: 1 }]));
  });

  it("то, что уже в заказе, прибавляется к своей строке: вторую сервер отвергает", async () => {
    await edit("agent", two);
    await goods();
    fireEvent.click(screen.getByTestId("stepper-plus-4"));
    done();
    save();
    await waitFor(() => expect(api.updateOrderItems).toHaveBeenCalledWith(7, [{ itemId: 12, quantity: 2 }]));
  });

  it("добавил и передумал — строка уходит совсем: возвращать нечего", async () => {
    await edit();
    await goods();
    fireEvent.click(screen.getByTestId("add-9"));
    done();
    fireEvent.click(screen.getByLabelText("Убрать Кофе"));
    expect(screen.queryByTestId("edit-line-9")).toBeNull();
    expect(off()).toBe(true);
  });

  it("каталог не загрузился — сказано словами и можно повторить тут же", async () => {
    api.getProducts.mockRejectedValue(new Error("Network Error"));
    await edit();
    await goods();
    expect(await screen.findByText("Не удалось загрузить товары")).toBeTruthy();
    api.getProducts.mockResolvedValue(CATALOG);
    // Кнопка в списке товаров, а не «Повторить» заказ на карточке под ним.
    fireEvent.click(within(screen.getByTestId("order-adding")).getByText("Повторить"));
    expect(await screen.findByTestId("add-9")).toBeTruthy();
  });
});

describe("скидка и примечание", () => {
  it("правит только офис: агенту сервер откажет", async () => {
    await edit("agent");
    expect(screen.queryByTestId("order-edit-discount")).toBeNull();
    expect(screen.queryByTestId("order-edit-note")).toBeNull();
  });

  it("примечание уходит одно: нетронутую скидку повтор бы округлил", async () => {
    await edit("operator", { discount: "23456.00", total: "976544.00" });
    expect(percent().value).toBe("2,35");
    set(note(), "Позвонить за час");
    save();
    await waitFor(() => expect(api.updateOrder).toHaveBeenCalledWith(7, { notes: "Позвонить за час" }));
    expect(api.updateOrderItems).not.toHaveBeenCalled();
  });

  it("стёртое примечание стирается, стёртая скидка снимается", async () => {
    // Пустое поле уходило как «не трогали», и убрать их было нельзя вовсе.
    await edit("operator");
    set(note(), "");
    set(percent(), "");
    expect(flat(screen.getByTestId("order-edit-total"))).toBe("Было950000сум1000000сум");
    save();
    await waitFor(() => expect(api.updateOrder).toHaveBeenCalledWith(7, { notes: "", discount: "0" }));
  });

  it("всё — одной кнопкой: сначала скидка, потом состав", async () => {
    await edit("ceo");
    fireEvent.click(screen.getByTestId("line-minus-3"));
    set(percent(), "7,5");
    save();
    await waitFor(() => expect(api.updateOrderItems).toHaveBeenCalledWith(7, [{ itemId: 11, quantity: 1 }]));
    expect(api.updateOrder).toHaveBeenCalledWith(7, { discount: "7.5" });
    expect(api.updateOrder.mock.invocationCallOrder[0]).toBeLessThan(api.updateOrderItems.mock.invocationCallOrder[0]);
  });

  it("правку коллеги, сделанную за это время, не затираем", async () => {
    await edit("operator");
    api.getOrderById.mockResolvedValue(order({ notes: "Коллега: звонить Дилшоду", discount: "100000.00", total: "900000.00" }));
    await act(async () => { await client.refetchQueries({ queryKey: ["order", "7"] }); });
    // Новое уже на карточке под правкой, а в самой правке — то, с чего начали.
    expect(await screen.findByText("Коллега: звонить Дилшоду")).toBeTruthy();
    expect(note().value).toBe("Вход со двора");
    fireEvent.click(screen.getByTestId("line-minus-3"));
    save();
    await waitFor(() => expect(api.updateOrderItems).toHaveBeenCalledWith(7, [{ itemId: 11, quantity: 1 }]));
    expect(api.updateOrder).not.toHaveBeenCalled();
  });
});

describe("сохранить", () => {
  it("прошло — страница закрыта, списки и сводки перечитываются", async () => {
    await edit();
    client.setQueryData(["companyOrders"], []);
    client.setQueryData(["dashboardKpis"], {});
    const asked = api.getOrderById.mock.calls.length;
    fireEvent.click(screen.getByTestId("line-plus-3"));
    save();
    await waitFor(() => expect(said()).toContain("Заказ обновлён"));
    expect(screen.queryByTestId("order-edit")).toBeNull();
    expect(screen.getByTestId("order-plate")).toBeTruthy();
    for (const key of ["companyOrders", "dashboardKpis"]) expect(client.getQueryState([key])?.isInvalidated).toBe(true);
    expect(api.getOrderById.mock.calls.length).toBeGreaterThan(asked);
    await settle();
  });

  it("отказ оставляет набранное, а повтор шлёт только то, что не прошло", async () => {
    await edit("operator");
    fireEvent.click(screen.getByTestId("line-plus-3"));
    set(percent(), "7");
    api.updateOrderItems.mockRejectedValueOnce(refusal("Чай: на складе 2, а в заказе 3"));
    // Скидка записалась: заказ с сервера приходит уже с ней.
    api.getOrderById.mockResolvedValue(order({ discount: "70000.00", total: "930000.00" }));
    save();
    await waitFor(() => expect(said()).toContain("на складе 2"));
    expect(api.updateOrder).toHaveBeenCalledWith(7, { discount: "7" });
    await settle(60);
    expect(line(3)).toContain("Изменено");
    fireEvent.click(screen.getByTestId("line-minus-3"));
    fireEvent.click(screen.getByTestId("line-minus-3"));
    save();
    await waitFor(() => expect(api.updateOrderItems).toHaveBeenLastCalledWith(7, [{ itemId: 11, quantity: 1 }]));
    expect(api.updateOrder).toHaveBeenCalledTimes(1);
  });
});

describe("выход", () => {
  it("ничего не менял — закрывается сразу; менял — спросит", async () => {
    await edit();
    back();
    expect(alert).not.toHaveBeenCalled();
    expect(screen.queryByTestId("order-edit")).toBeNull();
    fireEvent.click(screen.getByTestId("order-change"));
    fireEvent.click(await screen.findByTestId("line-minus-3"));
    back();
    expect(answer(alert, false)).toBe("Закрыть без сохранения?");
    expect(line(3)).toContain("Изменено");
    back();
    answer(alert, true);
    expect(screen.queryByTestId("order-edit")).toBeNull();
    // Открыли снова — прежнего набранного нет.
    fireEvent.click(screen.getByTestId("order-change"));
    await screen.findByTestId("order-edit");
    expect(line(3)).not.toContain("Изменено");
    await settle();
  });

  it("пока сохраняется, не закрыть: ответ придёт сюда", async () => {
    let finish: (v: unknown) => void = () => {};
    api.updateOrderItems.mockReturnValue(new Promise(r => { finish = r; }));
    await edit();
    fireEvent.click(screen.getByTestId("line-minus-3"));
    save();
    await waitFor(() => expect(api.updateOrderItems).toHaveBeenCalled());
    back();
    save();
    expect(alert).not.toHaveBeenCalled();
    expect(screen.getByTestId("order-edit")).toBeTruthy();
    expect(api.updateOrderItems).toHaveBeenCalledTimes(1);
    await act(async () => { finish({ success: true }); });
    await waitFor(() => expect(screen.queryByTestId("order-edit")).toBeNull());
    await settle();
  });

  it("«назад» телефона — на шаг: из товаров к правке, из правки к карточке; смахнуть карточку нельзя", async () => {
    const os = Platform.OS;
    const listeners: (() => boolean)[] = [];
    const heard = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_e, fn) => {
      listeners.push(fn as () => boolean);
      return { remove: () => { listeners.splice(listeners.indexOf(fn as () => boolean), 1); } };
    });
    const press = () => { let taken = false; act(() => { taken = listeners.at(-1)!(); }); return taken; };
    Platform.OS = "android";
    try {
      await edit();
      expect(mockNav.setOptions).toHaveBeenLastCalledWith({ gestureEnabled: false });
      fireEvent.click(screen.getByTestId("order-add-goods"));
      await screen.findByTestId("order-adding");
      fireEvent.click(screen.getByTestId("add-9"));
      expect(press()).toBe(true);
      expect(screen.queryByTestId("order-adding")).toBeNull();
      expect(line(9)).toContain("Добавлено");
      expect((usePreventRemove as jest.Mock).mock.calls.some(c => c[0] === true)).toBe(true);
      expect(press()).toBe(true);
      expect(answer(alert, true)).toBe("Закрыть без сохранения?");
      expect(screen.queryByTestId("order-edit")).toBeNull();
      expect(listeners).toHaveLength(0);
      expect(mockNav.setOptions).toHaveBeenLastCalledWith({ gestureEnabled: true });
      await settle();
    } finally {
      Platform.OS = os;
      heard.mockRestore();
    }
  });
});

describe("клавиатура", () => {
  const hung = watchKeyboard();

  it("искали товар — «Готово» и стрелка забирают её вместе со списком", async () => {
    await edit("agent", two);
    for (const leave of [() => fireEvent.click(screen.getByTestId("picker-done")), () => fireEvent.click(within(screen.getByTestId("order-adding")).getByLabelText("Назад"))]) {
      fireEvent.click(screen.getByTestId("order-add-goods"));
      tapField(await screen.findByTestId("picker-search"));
      leave();
      expect(typingIn()).toBeNull();
      await keyboardAway();
      expect(screen.queryByTestId("order-adding")).toBeNull();
    }
    expect(hung).toEqual([]);
  });
});
