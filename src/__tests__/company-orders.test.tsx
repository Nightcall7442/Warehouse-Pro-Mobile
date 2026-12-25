/**
 * Вкладка «Заказы» у директора и оператора: заказы всей фирмы.
 *
 * Нарочные поломки: показать числа чипов рядом с поиском — падает «числа
 * фирмы»; назвать сумму недогруженного дня — падает «список пришёл частью»;
 * спросить свои заказы — падает «свои не спрашивает».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  router: mockRouter,
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- настоящий зовёт раз на фокус
    useEffect(() => cb(), []);
  },
}));
jest.mock("../api", () => ({ getMyOrders: jest.fn(async () => []), createOrder: jest.fn(), createShop: jest.fn(), getCompanyOrders: jest.fn(), getOrderCounts: jest.fn(), setOrderStatus: jest.fn() }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import OrdersScreen from "../../app/(tabs)/orders";
import { flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";
import { keyboardAway, tapField, typingIn, watchKeyboard } from "../__mocks__/typing-double";
import { useLangStore } from "../i18n";
import { useOfflineStore } from "../store/offline";
import { useOrderView } from "../store/order-view";
import { useShopQueue } from "../store/shop-queue";

const api = require("../api") as Record<string, jest.Mock>;
const today = (h: number, m = 0) => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate(), h, m).toISOString(); };
const order = (id: number, status = "new", over: object = {}) => ({ id, orderNumber: `ЗК-${id}`, status, total: "100000", createdAt: today(9), shopId: id, shopName: `Лавка ${id}`, agentName: "Рустам", courierName: null, paymentMethod: null, deliveryStatus: null, ...over });
const COUNTS = { pendingCount: 3, newCount: 0, processingCount: 2, shippedCount: 0, awaitingMoneyCount: 1, deliveredCount: 9, cancelledCount: 0, returnedCount: 0 };
const asked = () => api.getCompanyOrders.mock.calls.at(-1)?.[0];

beforeEach(() => {
  useLangStore.setState({ lang: "ru" });
  signIn("ceo");
  useOrderView.setState({ view: "all", agent: null });
  useOfflineStore.setState({ orders: [], deliveryActions: [], loaded: true, syncingOrders: false, syncingActions: false } as never);
  useShopQueue.setState({ shops: [], loaded: true });
  api.getCompanyOrders.mockReset().mockResolvedValue({ data: [], total: 0 });
  api.getOrderCounts.mockReset().mockResolvedValue(COUNTS);
  api.setOrderStatus.mockReset().mockResolvedValue(undefined);
  api.getMyOrders.mockClear();
});

it.each(["ceo", "operator"])("%s видит заказы всей фирмы и чьи они; свои не спрашивает", async (role) => {
  signIn(role);
  api.getCompanyOrders.mockResolvedValue({ data: [order(1), order(2, "delivered", { agentName: "Дилфуза" })], total: 2 });
  showScreen(<OrdersScreen />);
  expect(await screen.findByText("Лавка 1")).toBeTruthy();
  expect(screen.getByText(/Дилфуза/)).toBeTruthy();
  expect(screen.getByText("Доставлен")).toBeTruthy();
  expect(api.getMyOrders).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Лавка 1"));
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "1" } });
});

it("чип: число с сервера, пустого нет; нажатие спрашивает только эти заказы", async () => {
  showScreen(<OrdersScreen />);
  await waitFor(() => expect(flat(screen.getByTestId("company-orders-filter"))).toContain("Ждутофиса3"));
  const chips = flat(screen.getByTestId("company-orders-filter"));
  expect(chips).toContain("Вобработке2");
  expect(chips).not.toContain("Новые");
  fireEvent.click(screen.getByText("Ждут офиса"));
  await waitFor(() => expect(asked()).toMatchObject({ status: "pending", page: 1 }));
  expect(await screen.findByText("Всё разобрано")).toBeTruthy();
});

it("удержанный заказ решают прямо в списке", async () => {
  api.getCompanyOrders.mockResolvedValue({ data: [order(5, "pending")], total: 1 });
  showScreen(<OrdersScreen />);
  fireEvent.click(await screen.findByTestId("hold-yes-5"));
  await waitFor(() => expect(api.setOrderStatus).toHaveBeenCalledWith(5, "new"));
});

it("список пришёл частью — сумму последнего дня не называем; весь — называем", async () => {
  api.getCompanyOrders.mockResolvedValue({ data: [order(1), order(2)], total: 90 });
  const part = showScreen(<OrdersScreen />);
  await screen.findByText("Лавка 1");
  expect(screen.queryByText(/2 заказа/)).toBeNull();
  part.unmount();
  api.getCompanyOrders.mockResolvedValue({ data: [order(1), order(2)], total: 2 });
  showScreen(<OrdersScreen />);
  expect(flat(await screen.findByText(/2 заказа/))).toContain("200000сум");
});

it("поиск: уходит запросом; числа фирмы рядом с ним не стоят", async () => {
  showScreen(<OrdersScreen />);
  await waitFor(() => expect(flat(screen.getByTestId("company-orders-filter"))).toContain("Ждутофиса3"));
  fireEvent.click(screen.getByTestId("company-orders-search-open"));
  fireEvent.change(await screen.findByTestId("company-orders-search"), { target: { value: " Барака " } });
  await waitFor(() => expect(asked()).toMatchObject({ search: "Барака" }));
  expect(await screen.findByText("Ничего не нашлось")).toBeTruthy();
  expect(flat(screen.getByTestId("company-orders-filter"))).not.toMatch(/\d/);
});

it("заказы одного человека: его имя в шапке, стрелка возвращает всех", async () => {
  useOrderView.getState().show("all", { id: 5, name: "Рустам Собиров" });
  showScreen(<OrdersScreen />);
  await waitFor(() => expect(asked()).toMatchObject({ agentIds: [5] }));
  expect(screen.getByText("Рустам Собиров")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Назад"));
  await waitFor(() => expect(asked()?.agentIds).toBeUndefined());
});

it("сбой связи — не «заказов нет»", async () => {
  api.getCompanyOrders.mockRejectedValue(new Error("Network Error"));
  const lost = showScreen(<OrdersScreen />);
  expect(await screen.findByText("Не удалось загрузить заказы")).toBeTruthy();
  expect(screen.queryByText("Заказов нет")).toBeNull();
  lost.unmount();
  api.getCompanyOrders.mockResolvedValue({ data: [], total: 0 });
  showScreen(<OrdersScreen />);
  expect(await screen.findByText("Заказов нет")).toBeTruthy();
  await settle();
});

describe("клавиатура", () => {
  const hung = watchKeyboard();

  it("закрыли поиск — она уходит раньше его поля", async () => {
    showScreen(<OrdersScreen />);
    fireEvent.click(await screen.findByTestId("company-orders-search-open"));
    tapField(await screen.findByTestId("company-orders-search"));
    fireEvent.click(screen.getByTestId("company-orders-search-open"));
    expect(typingIn()).toBeNull();
    await keyboardAway();
    expect(screen.queryByTestId("company-orders-search")).toBeNull();
    expect(hung).toEqual([]);
  });
});
