/**
 * Деньги и возврат на экране «Результат доставки» — то, что уходит на сервер.
 *
 *   · «Оплачен полностью» при предоплате шлёт остаток, а не всю сумму;
 *   · после частичного возврата скидка заказа остаётся процентом;
 *   · дробное количество возврата вводится по знаку, больше заказанного — нет;
 *   · срок долга, набранный до смены исхода, с полным возвратом не уходит.
 *
 * Нарочные поломки: paidAmount = String(orderTotal); вычитай возврат без
 * скидки; пересчитывай поле через Number() на каждом нажатии; убери asksDue.
 */
jest.mock("expo-haptics", () => ({ notificationAsync: jest.fn(async () => {}), NotificationFeedbackType: { Success: "s", Warning: "w", Error: "e" } }));
jest.mock("expo-network", () => ({ getNetworkStateAsync: jest.fn(async () => ({ isConnected: true })) }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("react-native-reanimated", () => {
  const { View } = require("react-native");
  return { __esModule: true, default: { View, createAnimatedComponent: (c: unknown) => c }, useSharedValue: (v: unknown) => ({ value: v }), useAnimatedStyle: () => ({}), withSpring: (v: unknown) => v, withTiming: (v: unknown) => v };
});
jest.mock("expo-router", () => ({ useLocalSearchParams: () => ({ id: "5" }), useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("../api", () => ({ getOrderById: jest.fn(), completeDelivery: jest.fn() }));

import React from "react";
import { Alert } from "react-native";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as api from "../api";
import { useAuthStore } from "../store/auth";
import { keptAfterReturn, dueNow } from "../lib/order-money";

const mock = api as unknown as Record<string, jest.Mock>;
const ORDER = {
  id: 5, orderNumber: "ORD-5", status: "shipped", total: "900.00", subtotal: "1000.00", discount: "100.00", paidTotal: "0.00",
  shop: { id: 1, name: "Альфа" }, items: [{ id: 71, productId: 7, productName: "Сыр", quantity: "10.00", unitPrice: "100.00", subtotal: "1000.00", unit: "kg" }],
};

const open = async (over: Record<string, unknown> = {}) => {
  mock.getOrderById.mockResolvedValue({ ...ORDER, ...over });
  const Deliver = require("../../app/order/deliver").default as React.ComponentType;
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Deliver /></QueryClientProvider>);
  await screen.findByText(/ORD-5/);
};
/** Нажать «Завершить» и подтвердить; вернуть то, что ушло на сервер. */
const submit = async () => {
  jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => { buttons?.find(b => b.style !== "cancel")?.onPress?.(); });
  fireEvent.click(screen.getByText("ЗАВЕРШИТЬ ДОСТАВКУ"));
  await waitFor(() => expect(mock.completeDelivery).toHaveBeenCalled());
  return mock.completeDelivery.mock.calls[0][0];
};
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

beforeAll(() => { require("../../app/order/deliver"); }, 30_000);
beforeEach(() => {
  jest.restoreAllMocks();
  mock.completeDelivery.mockReset().mockResolvedValue({ result: "paid" });
  useAuthStore.setState({ isAuthenticated: true, user: { id: 9, name: "Курьер", role: "courier" } as never });
});

describe("результат доставки", () => {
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

  it("дробный возврат вводится по знаку; больше заказанного поле не принимает", async () => {
    await open();
    fireEvent.click(screen.getByText("Частичный возврат"));
    const field = () => screen.getByTestId("return-qty-71") as HTMLInputElement;
    type(field(), "2,");
    expect(field().value).toBe("2,");
    type(field(), "2,5");
    expect(field().value).toBe("2,5");
    // Осталось 7,5 × 100 минус 10 % скидки.
    expect(screen.getByText(/за оставшееся 675/)).toBeTruthy();
    expect(await submit()).toMatchObject({ result: "partial_returned", returnedItems: [{ itemId: 71, returnedQty: 2.5 }] });
    type(field(), "25");
    expect(field().value).toBe("10");
  });

  it("срок долга с полным возвратом не уходит", async () => {
    await open();
    fireEvent.click(screen.getByText("Частично оплачен"));
    type(screen.getByPlaceholderText("15.09.2026"), "15.09.2027");
    fireEvent.click(screen.getByText("Возврат"));
    const sent = await submit();
    expect(sent.result).toBe("returned");
    expect(sent.debtDueDate).toBeUndefined();
    expect(sent.paidAmount).toBeUndefined();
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
