/**
 * Карточка заказа: кнопки только те, что сработают, правка без потерь,
 * загруженное не прячется.
 *
 * Нарочные поломки: показать курьеру действия — падает «курьер только читает»;
 * погасить отказ каталога в пустой список — «каталог не загрузился»; закрыть
 * окно на отказе — «отказ оставляет окно»; спрятать заказ при обрыве —
 * «обновить не удалось»; убрать охрану черновика — «набранное сообщение».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ id: "7" }),
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- настоящий зовёт раз на фокус
    useEffect(() => cb(), []);
  },
}));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../api", () => {
  const fns: Record<string, jest.Mock> = {};
  return new Proxy(fns, { get(target, name: string) { if (name === "__esModule") return true; return (target[name] ??= jest.fn(async () => [])); } });
});

import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePreventRemove } from "expo-router/react-navigation";
import OrderDetailScreen from "../../app/order/[id]";
import { flat, settle, signIn } from "../__mocks__/screen-doubles";
import { useLangStore } from "../i18n";
import { useToastStore } from "../store/toast";

const api = require("../api") as Record<string, jest.Mock>;
const refusal = (text: string) => Object.assign(new Error(text), { serverRejected: true, forHumans: true });
const order = (over: object = {}) => ({
  id: 7, orderNumber: "ЗК-7", status: "new", total: "950000.00", subtotal: "1000000.00", discount: "50000.00", createdAt: "2026-12-24T06:00:00.000Z", notes: "Позвонить", holdReason: null,
  shop: { id: 1, name: "Барака", address: "", debt: "0" }, agent: { id: 5, name: "Рустам" },
  items: [{ id: 11, productId: 3, productName: "Чай", quantity: "2.00", unitPrice: "500000.00", subtotal: "1000000.00", unit: "piece" }], ...over,
});
let client: QueryClient;
const open = async (role: string, over: object = {}) => {
  signIn(role);
  api.getOrderById.mockResolvedValue(order(over));
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = render(<QueryClientProvider client={client}><OrderDetailScreen /></QueryClientProvider>);
  await screen.findByText("Чай");
  return page;
};
const said = () => useToastStore.getState().toast?.message ?? "";
const guarded = () => (usePreventRemove as jest.Mock).mock.calls.at(-1)?.[0];

beforeEach(() => {
  useLangStore.setState({ lang: "ru" });
  useToastStore.setState({ toast: null });
  for (const fn of ["getOrderById", "updateOrder", "updateOrderItems", "getProducts", "getOrderComments", "addOrderComment"]) api[fn].mockReset();
  for (const fn of ["updateOrder", "updateOrderItems", "addOrderComment"]) api[fn].mockResolvedValue(undefined);
  for (const fn of ["getProducts", "getOrderComments"]) api[fn].mockResolvedValue([]);
});

describe("кому что можно", () => {
  it("курьер только читает: сервер откажет ему в правке, отмене, сроке и переписке", async () => {
    await open("courier");
    for (const label of ["Изменить", "Отменить", "Повторить заказ"]) expect(screen.queryByText(label)).toBeNull();
    expect(screen.queryByPlaceholderText("Написать по заказу…")).toBeNull();
    expect(screen.queryByLabelText(/^День доставки/)).toBeNull();
    // Переписку курьеру не отдают и на чтение — отказ стоял бы на экране.
    expect(api.getOrderComments).not.toHaveBeenCalled();
    expect(screen.getByText("Срок не называли")).toBeTruthy();
  });

  it("агент правит, отменяет, переносит и пишет", async () => {
    await open("agent");
    for (const label of ["Изменить", "Отменить"]) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByPlaceholderText("Написать по заказу…")).toBeTruthy();
    expect(screen.getAllByLabelText(/^День доставки/).length).toBeGreaterThan(5);
    await settle();
  });
});

describe("правка", () => {
  const edit = async () => fireEvent.click(await screen.findByText("Изменить"));
  const save = () => fireEvent.click(screen.getByTestId("order-edit-save"));
  const type = (text: string) => fireEvent.change(screen.getByLabelText("Чай"), { target: { value: text } });

  it("заметку офис правит, не трогая скидку", async () => {
    await open("operator");
    await edit();
    fireEvent.click(screen.getByText("Детали"));
    fireEvent.change(screen.getByTestId("order-edit-note"), { target: { value: "" } });
    save();
    await waitFor(() => expect(api.updateOrder).toHaveBeenCalledWith(7, { notes: "" }));
    expect(api.updateOrderItems).not.toHaveBeenCalled();
  });

  it("сохранилось — окно закрыто, списки и сводки перечитываются", async () => {
    await open("agent");
    client.setQueryData(["companyOrders"], []);
    client.setQueryData(["dashboardKpis"], {});
    await edit();
    type("3");
    save();
    await waitFor(() => expect(api.updateOrderItems).toHaveBeenCalledWith(7, [{ itemId: 11, quantity: 3 }]));
    expect(api.updateOrder).not.toHaveBeenCalled();
    await waitFor(() => expect(said()).toContain("Заказ обновлён"));
    for (const key of ["companyOrders", "dashboardKpis"]) expect(client.getQueryState([key])?.isInvalidated).toBe(true);
    expect(api.getOrderById.mock.calls.length).toBeGreaterThan(1);
  });

  it("отказ оставляет окно с набранным, повтор шлёт только то, что не прошло", async () => {
    await open("operator");
    await edit();
    type("30");
    fireEvent.click(screen.getByText("Детали"));
    fireEvent.change(screen.getByTestId("order-edit-discount"), { target: { value: "7" } });
    api.updateOrderItems.mockRejectedValueOnce(refusal("Чай: на складе 12, а в заказе 30"));
    // Скидка записалась: заказ с сервера приходит уже с ней.
    api.getOrderById.mockResolvedValue(order({ discount: "70000.00", total: "930000.00" }));
    save();
    await waitFor(() => expect(said()).toContain("на складе 12"));
    expect(api.updateOrder).toHaveBeenCalledWith(7, { discount: "7" });
    await settle(60);

    fireEvent.click(screen.getByText("Товары"));
    type("12");
    save();
    await waitFor(() => expect(api.updateOrderItems).toHaveBeenLastCalledWith(7, [{ itemId: 11, quantity: 12 }]));
    expect(api.updateOrder).toHaveBeenCalledTimes(1);
  });

  it("каталог не загрузился — повторить можно тут же", async () => {
    await open("agent");
    api.getProducts.mockRejectedValueOnce(new Error("Network Error"));
    await edit();
    fireEvent.click(screen.getByText("Добавить товар"));
    expect(await screen.findByText(/Каталог не загрузился/)).toBeTruthy();
    api.getProducts.mockResolvedValue([{ id: 9, name: "Кофе", unitPrice: "30000.00" }]);
    fireEvent.click(screen.getByText("Повторить"));
    fireEvent.click(await screen.findByText("Кофе"));
    save();
    await waitFor(() => expect(api.updateOrderItems).toHaveBeenCalledWith(7, [{ productId: 9, quantity: 1 }]));
  });
});

describe("загруженное не прячется", () => {
  it("обновить не удалось — заказ на экране, и сказано, что он не свежий", async () => {
    const { container } = await open("agent");
    api.getOrderById.mockRejectedValue(new Error("Network Error"));
    await act(async () => { await client.refetchQueries({ queryKey: ["order", "7"] }); });
    expect(await screen.findByTestId("stale-note")).toBeTruthy();
    expect(flat(container)).toContain("Чай");
    expect(screen.queryByText("Заказ не загрузился")).toBeNull();
  });

  it("сервер отказал — заказа у человека больше нет, и карточки тоже", async () => {
    await open("agent");
    api.getOrderById.mockRejectedValue(refusal("Заказ не найден"));
    await act(async () => { await client.refetchQueries({ queryKey: ["order", "7"] }); });
    expect(await screen.findByText("Заказ не найден")).toBeTruthy();
    expect(screen.queryByText("Чай")).toBeNull();
  });
});

describe("что было с заказом", () => {
  it("не довезли: причина, кто и когда", async () => {
    await open("agent", { deliveryFailures: [{ id: 2, at: "2026-12-23T09:30:00.000Z", reason: "Магазин закрыт", courierName: "Санжар" }, { id: 1, at: "2026-12-22T09:30:00.000Z", reason: null, courierName: null }] });
    const block = flat(screen.getByTestId("order-failures"));
    expect(block).toContain("Недовезли:Магазинзакрыт23декабря");
    expect(block).toContain("Санжар");
    expect(block).toMatch(/Недовезли22декабря,\d\d:\d\d$/);
    await settle();
  });

  it("набран без связи — видно, когда дошёл", async () => {
    const { container } = await open("agent", { receivedAt: "2026-12-25T04:00:00.000Z" });
    expect(flat(container)).toMatch(/Набранбезсвязи,дошёл25декабря2026,\d\d:\d\d/);
    await settle();
  });

  it("старый сервер полей не шлёт — лишних строк нет", async () => {
    const { container } = await open("agent");
    expect(screen.queryByTestId("order-failures")).toBeNull();
    expect(flat(container)).not.toContain("Набранбезсвязи");
    await settle();
  });

  it("даты — на языке телефона", async () => {
    useLangStore.setState({ lang: "uz" });
    const { container } = await open("agent");
    expect(flat(container)).toContain("24-dekabr2026");
    await settle();
  });
});

describe("переписка", () => {
  it("набранное сообщение не пропадает от «назад», отправленное не держит", async () => {
    await open("agent");
    await settle();
    expect(guarded()).toBe(false);
    fireEvent.change(screen.getByPlaceholderText("Написать по заказу…"), { target: { value: "Приеду после обеда" } });
    expect(guarded()).toBe(true);
    fireEvent.click(screen.getByLabelText("Отправить сообщение"));
    await waitFor(() => expect(api.addOrderComment).toHaveBeenCalledWith(7, "Приеду после обеда"));
    await waitFor(() => expect(guarded()).toBe(false));
  });

  it("не ушло — сказано почему, текст на месте", async () => {
    await open("agent");
    api.addOrderComment.mockRejectedValue(refusal("Заказ закрыт для переписки"));
    const field = screen.getByPlaceholderText("Написать по заказу…") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "Приеду после обеда" } });
    fireEvent.click(screen.getByLabelText("Отправить сообщение"));
    await waitFor(() => expect(said()).toContain("Заказ закрыт для переписки"));
    expect(field.value).toBe("Приеду после обеда");
  });
});
