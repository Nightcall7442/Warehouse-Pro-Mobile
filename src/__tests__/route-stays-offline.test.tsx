/**
 * Маршрут курьера не пропадает, когда обновить его не удалось.
 *
 *   · загрузился, потом связь пропала — точки на месте, и сказано, что они
 *     загружены раньше;
 *   · не загружался ни разу — честный сбой, а не пустой маршрут.
 *
 * Нарочная поломка: верни в deliveries.tsx `if (isError)` без `&& !deliveries` —
 * упадёт первый тест.
 */
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => {}), selectionAsync: jest.fn(async () => {}), notificationAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" }, NotificationFeedbackType: { Success: "success", Error: "error" },
}));
jest.mock("react-native-reanimated", () => {
  const { View } = require("react-native");
  return { __esModule: true, default: { View, createAnimatedComponent: (c: unknown) => c }, FadeIn: { duration: () => ({}), delay: () => ({ duration: () => ({}) }) },
    useSharedValue: (v: unknown) => ({ value: v }), useAnimatedStyle: () => ({}), withSpring: (v: unknown) => v, withTiming: (v: unknown) => v };
});
jest.mock("expo-network", () => ({ getNetworkStateAsync: jest.fn(async () => ({ isConnected: false })) }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock("../hooks/useRefreshOnFocus", () => ({ useRefreshOnFocus: jest.fn() }));
jest.mock("../hooks/useScrollTopOnFocus", () => ({ useScrollTopOnFocus: () => ({ current: null }) }));
jest.mock("../api", () => ({
  listMyDeliveries: jest.fn(), getCourierKpi: jest.fn(async () => null),
  markOutForDelivery: jest.fn(), markDelivered: jest.fn(), markFailed: jest.fn(),
}));

import React from "react";
import { render, screen, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as api from "../api";

const list = (api as unknown as Record<string, jest.Mock>).listMyDeliveries;
const ORDER = {
  id: 5, orderNumber: "ORD-5", status: "assigned", deliveryStatus: "assigned", shopId: 1, shopName: "Магазин Альфа",
  shopAddress: "ул. Навои, 1", total: "1000.00", paymentMethod: "cash", items: [], createdAt: "2026-12-23T04:00:00Z",
};

const open = () => {
  const Deliveries = require("../../app/(tabs)/deliveries").default as React.ComponentType;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><Deliveries /></QueryClientProvider>);
  return client;
};

beforeAll(() => { require("../../app/(tabs)/deliveries"); }, 30_000);
beforeEach(() => list.mockReset());

describe("маршрут без связи", () => {
  it("загруженный маршрут переживает неудачное обновление", async () => {
    list.mockResolvedValueOnce([ORDER]);
    const client = open();
    await screen.findByText(/Магазин Альфа/);
    expect(screen.queryByTestId("stale-note")).toBeNull();

    list.mockRejectedValue(new Error("Network Error"));
    await act(async () => { await client.refetchQueries({ queryKey: ["myDeliveries"] }); });

    await waitFor(() => expect(screen.getByTestId("stale-note")).toBeTruthy());
    expect(screen.getByText(/Магазин Альфа/)).toBeTruthy();
  });

  it("ни разу не загрузился — сбой, а не пустой маршрут", async () => {
    list.mockRejectedValue(new Error("Network Error"));
    open();
    expect(await screen.findByText("Не удалось загрузить доставки")).toBeTruthy();
    expect(screen.queryByText("Нет заказов на доставку")).toBeNull();
  });
});
