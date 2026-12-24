/**
 * Ван-селлинг на телефоне водителя.
 *
 *   · карточка «Моя машина» молчит, пока ван-селлинг выключен или машины нет;
 *   · экран машины говорит, сколько сдать наличными и какой за человеком долг;
 *   · продажа уходит с суммой СЕРВЕРА (прайс-лист магазина), а не каталога;
 *   · больше, чем в машине, не набрать.
 *
 * Нарочная поломка: посчитай итог по unitPrice — упадёт «сумма сервера».
 */
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => {}), selectionAsync: jest.fn(async () => {}), notificationAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" }, NotificationFeedbackType: { Success: "success", Error: "error" },
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ vanId: "7" }),
  router: { back: mockBack, push: mockPush },
  useRouter: () => ({ back: mockBack, push: mockPush, replace: jest.fn() }),
  useFocusEffect: jest.fn(),
}));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../api", () => ({
  getMyCash: jest.fn(async () => null), getMyDebts: jest.fn(), getReceivablesAging: jest.fn(),
  getVanStatus: jest.fn(), getMyVans: jest.fn(), getVanDay: jest.fn(), getVanDebts: jest.fn(), getVanShops: jest.fn(), getVanQuote: jest.fn(), vanSale: jest.fn(),
}));

import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as api from "../api";
import { MoneyRows } from "../components/home/MoneyRows";
import { useVanQueue } from "../store/van-queue";
import { flat, signIn } from "../__mocks__/screen-doubles";

const mock = api as unknown as Record<string, jest.Mock>;
const VAN = { id: 7, name: "Газель", plate: "01 A 123 AA", items: 1, units: 3, value: 300 };
const show = (node: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>{node}</QueryClientProvider>);

beforeAll(() => { require("../../app/van/index"); require("../../app/van/sell"); }, 30_000);
beforeEach(() => {
  jest.clearAllMocks();
  signIn("courier");
  useVanQueue.setState({ sales: [], loaded: true });
  mock.getVanStatus.mockResolvedValue({ enabled: true, planAllows: true });
  mock.getMyVans.mockResolvedValue([VAN]);
  mock.getVanDebts.mockResolvedValue({ people: [{ userId: 3, balance: 4500 }] });
  mock.getVanDay.mockResolvedValue({
    since: null, sales: [{ id: 1, orderNumber: "№1", shopName: "Альфа", total: 200, paymentMethod: "cash", cash: 200, credit: 0, closed: false }],
    lines: [{ productId: 1, name: "Сок", unit: "pcs", unitPrice: 100, loaded: 5, sold: 2, onHand: 3, sellable: 3 }],
    totals: { count: 1, total: 200, cash: 7200, nonCash: 0, credit: 0 },
  });
  mock.getVanShops.mockResolvedValue([{ id: 9, name: "Магазин Бета", ownerName: null, address: null, debt: "0", creditLimit: null }]);
  mock.getVanQuote.mockResolvedValue({ total: 90, lines: [{ productId: 1, price: 90 }] });
  mock.vanSale.mockResolvedValue({ id: 5, orderNumber: "№5", total: 90, idempotent: false });
});

describe("ван-селлинг на телефоне", () => {
  it("карточка: выключено — нет и лишнего запроса; включено — ведёт к машине", async () => {
    mock.getVanStatus.mockResolvedValue({ enabled: false, planAllows: true });
    const off = show(<MoneyRows role="courier" />);
    await waitFor(() => expect(mock.getVanStatus).toHaveBeenCalled());
    expect(mock.getMyVans).not.toHaveBeenCalled();
    expect(screen.queryByTestId("home-van-card")).toBeNull();
    off.unmount();
    mock.getVanStatus.mockResolvedValue({ enabled: true, planAllows: true });
    show(<MoneyRows role="courier" />);
    expect(await screen.findByTestId("home-van-card")).toBeTruthy();
  });

  it("машина: сколько сдать и долг за недостачу", async () => {
    const Screen = require("../../app/van/index").default;
    show(<Screen />);
    expect((await screen.findByTestId("van-cash")).textContent?.replace(/\D/g, "")).toBe("7200");
    expect((await screen.findByTestId("van-debt")).textContent?.replace(/\D/g, "")).toBe("4500");
    expect(screen.getByText("Сок")).toBeTruthy();
  });

  it("продажа: сумма сервера, а не каталога; сверх остатка — нельзя", async () => {
    const Screen = require("../../app/van/sell").default;
    show(<Screen />);
    fireEvent.click(await screen.findByText("Магазин Бета"));
    fireEvent.click(await screen.findByTestId("add-1"));
    // В кузове три: четыре окно количества не принимает.
    fireEvent.click(screen.getByTestId("amount-1"));
    fireEvent.change(await screen.findByTestId("amount-input"), { target: { value: "4" } });
    expect(screen.getByText("В машине только 3 шт")).toBeTruthy();
    fireEvent.click(screen.getByTestId("amount-save"));
    fireEvent.change(screen.getByTestId("amount-input"), { target: { value: "1" } });
    fireEvent.click(screen.getByTestId("amount-save"));
    await waitFor(() => expect(flat(screen.getByTestId("picker-summary"))).toContain("90"));
    fireEvent.click(screen.getByTestId("picker-done"));
    await waitFor(() => expect(screen.getByTestId("van-sale-total").textContent?.replace(/\D/g, "")).toBe("90"));
    expect(mock.getVanQuote.mock.calls.every(([q]) => q.items.every((i: { quantity: number }) => i.quantity <= 3))).toBe(true);
    expect(mock.vanSale).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("van-sale-submit"));
    await waitFor(() => expect(mock.vanSale).toHaveBeenCalledTimes(1));
    expect(mock.vanSale.mock.calls[0][0]).toMatchObject({ vanId: 7, shopId: 9, items: [{ productId: 1, quantity: 1 }], paymentMethod: "cash", paidAmount: 90, expectedTotal: 90 });
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });
});
