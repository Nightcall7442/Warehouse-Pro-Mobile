/**
 * Страница заказа у офиса: решение по удержанному, отмена, скидка.
 *
 * Нарочные поломки: отменять заказ в обработке через order.cancel — падает
 * «в обработке» (сервер снимает так только новые); показать агенту кнопки
 * решения — падает «агент ждёт»; вывести процент без округления — падает «до сотых».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
const mockRedirect = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Redirect: (p: { href: string }) => { mockRedirect(p.href); return null; },
  useRouter: () => mockRouter,
  router: mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- настоящий зовёт раз на фокус
    useEffect(() => cb(), []);
  },
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" }, NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
}));
jest.mock("../api", () => {
  const fns: Record<string, jest.Mock> = {};
  return new Proxy(fns, { get(target, name: string) { if (name === "__esModule") return true; return (target[name] ??= jest.fn(async () => [])); } });
});

import React from "react";
import { Alert } from "react-native";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import OrderDetailScreen from "../../app/order/[id]";
import { answer, flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";
import { useLangStore } from "../i18n";

const api = require("../api") as Record<string, jest.Mock>;
const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const order = (status: string, over: object = {}) => ({
  id: 7, orderNumber: "ЗК-7", status, total: "976500.00", subtotal: "1000000.00", discount: "23500.00", createdAt: "2026-12-24T06:00:00.000Z", notes: "", holdReason: null,
  shop: { id: 1, name: "Барака", address: "", debt: "0" }, agent: { id: 5, name: "Рустам" },
  items: [{ id: 1, productId: 3, productName: "Чай", quantity: "2.00", unitPrice: "500000.00", subtotal: "1000000.00", unit: "pcs" }], ...over,
});
const open = async (role: string, status: string, over: object = {}) => {
  signIn(role);
  api.getOrderById.mockResolvedValue(order(status, over));
  const page = showScreen(<OrderDetailScreen />);
  await screen.findByText("Чай");
  return page;
};

beforeEach(() => {
  useLangStore.setState({ lang: "ru" });
  mockParams = { id: "7" };
  alert.mockClear();
  for (const fn of ["getOrderById", "setOrderStatus", "cancelOrder"]) api[fn].mockReset();
  api.setOrderStatus.mockResolvedValue(undefined);
  api.cancelOrder.mockResolvedValue(undefined);
});

describe("заказ ждёт офиса", () => {
  it.each(["ceo", "operator"])("%s решает прямо здесь", async (role) => {
    await open(role, "pending", { holdReason: "Скидка 12% выше порога 10% для полевых сотрудников" });
    fireEvent.click(screen.getByTestId("order-approve"));
    await waitFor(() => expect(api.setOrderStatus).toHaveBeenCalledWith(7, "new"));
  });

  it("отклонить — только после «да»", async () => {
    await open("ceo", "pending");
    fireEvent.click(screen.getByTestId("order-decline"));
    expect(api.setOrderStatus).not.toHaveBeenCalled();
    expect(answer(alert, true)).toBe("Отклонить заказ?");
    await waitFor(() => expect(api.setOrderStatus).toHaveBeenCalledWith(7, "cancelled"));
  });

  it("агент ждёт ответа: причина есть, кнопок нет", async () => {
    await open("agent", "pending", { holdReason: "Скидка 12% выше порога 10% для полевых сотрудников" });
    expect(screen.getByText(/Скидка 12% выше порога/)).toBeTruthy();
    expect(screen.queryByTestId("order-approve")).toBeNull();
    expect(screen.queryByTestId("order-decline")).toBeNull();
  });

  it("заказ уже в работе — решать нечего", async () => {
    await open("ceo", "new");
    expect(screen.queryByTestId("order-approve")).toBeNull();
  });
});

describe("отмена", () => {
  it("новый снимается отменой", async () => {
    await open("agent", "new");
    fireEvent.click(screen.getByText("Отменить"));
    answer(alert, true);
    await waitFor(() => expect(api.cancelOrder).toHaveBeenCalledWith(7));
    expect(api.setOrderStatus).not.toHaveBeenCalled();
  });

  it("в обработке: офису — сменой статуса, отмену сервер для него не примет", async () => {
    await open("operator", "processing");
    fireEvent.click(screen.getByText("Отменить"));
    answer(alert, true);
    await waitFor(() => expect(api.setOrderStatus).toHaveBeenCalledWith(7, "cancelled"));
    expect(api.cancelOrder).not.toHaveBeenCalled();
  });

  it("в обработке агенту отмена не предлагается: сервер откажет", async () => {
    await open("agent", "processing");
    expect(screen.queryByText("Отменить")).toBeNull();
  });
});

describe("удаление", () => {
  it.each([["agent", "new", false], ["operator", "new", true], ["ceo", "cancelled", true], ["operator", "delivered", false]])("%s, %s: %s", async (role, status, shown) => {
    await open(role, status);
    expect(screen.queryByTestId("order-delete") !== null).toBe(shown);
    await settle();
  });

  it("после «да» — назад в список; удалённый заказ заново не спрашиваем", async () => {
    api.deleteOrder.mockReset().mockResolvedValue(undefined);
    mockRouter.back.mockClear();
    await open("operator", "cancelled");
    const asked = api.getOrderById.mock.calls.length;
    fireEvent.click(screen.getByTestId("order-delete"));
    expect(api.deleteOrder).not.toHaveBeenCalled();
    expect(answer(alert, true)).toBe("Удалить заказ?");
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(api.deleteOrder).toHaveBeenCalledWith(7);
    await settle();
    expect(api.getOrderById.mock.calls.length).toBe(asked);
  });
});

it("скидка — деньгами и ровным процентом", async () => {
  const { container } = await open("agent", "new");
  expect(flat(container)).toContain("Скидка2,35%−23500сум");
  expect(flat(container)).toContain("Итого976500сум");
  await settle();
});

it("процент, который не делится нацело, — до сотых, а не «7,142857142857142»", async () => {
  await open("agent", "new", { subtotal: "700000.00", discount: "50000.00", total: "650000.00" });
  expect(flat(screen.getByTestId("order-receipt"))).toContain("Скидка7,14%−50000сум");
  await settle();
});
