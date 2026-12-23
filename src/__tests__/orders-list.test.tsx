/**
 * Вкладка «Заказы»: дни, отбор, очередь с телефона — сам экран, а не строки кода.
 *
 * Нарочные поломки: считать день по createdAt.slice(0, 10) — падает «после
 * полуночи» (пояс Ташкента); прибавлять отменённые к сумме дня — падает «сумма
 * дня»; оставить выбранным чип, которого больше нет, — падает «чип исчез».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  router: mockRouter,
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- настоящий зовёт раз на фокус
    useEffect(() => cb(), []);
  },
}));
jest.mock("../api", () => ({ getMyOrders: jest.fn(), createOrder: jest.fn(), createShop: jest.fn() }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));

import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import OrdersScreen from "../../app/(tabs)/orders";
import { useAuthStore } from "../store/auth";
import { useLangStore } from "../i18n";
import { useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";
import { rowsByDay } from "../lib/order-days";

const api = require("../api") as Record<string, jest.Mock>;
const at = (daysBack: number, h: number, m = 0) => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate() - daysBack, h, m).toISOString(); };
const order = (id: number, status: string, total: string, createdAt: string) => ({ id, orderNumber: `ЗК-${id}`, shopName: `Лавка ${id}`, total, status, createdAt });
const flat = (el: Element) => (el.textContent ?? "").replace(/\s/g, "");
let client: QueryClient;
function show() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={client}><OrdersScreen /></QueryClientProvider>);
}
const queued = (over: object) => ({ id: "q1", shopName: "Навруз", createdAt: at(0, 9, 40), synced: false, ownerId: 10, status: "pending",
  input: { shopId: 1, items: [{ productId: 7, quantity: 2, unitPrice: 12000 }], idempotencyKey: "1b7a1c2e-3d4f-4a5b-8c6d-7e8f9a0b1c2d" }, ...over });

beforeEach(() => {
  useLangStore.setState({ lang: "ru" });
  useAuthStore.setState({ user: { id: 10, name: "Агент", role: "agent" } as never, isLoading: false } as never);
  useOfflineStore.setState({ orders: [], deliveryActions: [], loaded: true, syncingOrders: false, syncingActions: false } as never);
  useShopQueue.setState({ shops: [], loaded: true });
  api.getMyOrders.mockReset().mockResolvedValue([]);
  mockRouter.push.mockClear();
});

describe("лента", () => {
  it("строка: магазин, номер и время, сумма, состояние; задержанный — «Ждёт офиса»; ведёт в заказ", async () => {
    api.getMyOrders.mockResolvedValue([order(1, "pending", "2150000", at(0, 9, 5)), order(2, "delivered", "940000.00", at(1, 18))]);
    const { container } = show();
    fireEvent.click(await screen.findByText("Лавка 1"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "1" } });
    expect(screen.getByText("Ждёт офиса")).toBeTruthy();
    expect(screen.getByText("09:05 · ЗК-1")).toBeTruthy();
    expect(screen.getByText("Доставлен")).toBeTruthy();
    expect(flat(container)).toContain("Сегодня1заказ·2150000сум");
    expect(flat(container)).toContain("Вчера1заказ·940000сум");
  });

  it("сумма дня — без отменённых и возвращённых; счёт — со всеми", async () => {
    api.getMyOrders.mockResolvedValue([order(1, "new", "100", at(0, 9)), order(2, "cancelled", "5000", at(0, 10)), order(3, "returned", "7000", at(0, 11))]);
    const { container } = show();
    await screen.findByText("Лавка 1");
    expect(flat(container)).toContain("Сегодня3заказа·100сум");
  });

  it("заказ сразу после полуночи — сегодняшний, по часам телефона", () => {
    const rows = rowsByDay([order(1, "new", "1", at(0, 0, 10)), order(2, "new", "1", at(0, 13)), order(3, "new", "1", at(1, 23, 50))], "all");
    expect(rows.map(r => r.key.slice(0, 1))).toEqual(["d", "o", "o", "d", "o"]);
    expect(rows.filter(r => r.type === "order").map(r => r.type === "order" && [r.order.id, r.first, r.last])).toEqual([[2, true, false], [1, false, true], [3, true, true]]);
  });

  it("чипы — только непустые; отбор оставляет своё; чип исчез — снова весь список", async () => {
    api.getMyOrders.mockResolvedValue([order(1, "new", "1", at(0, 9)), order(2, "processing", "1", at(0, 8)), order(3, "shipped", "1", at(0, 7))]);
    show();
    await screen.findByText("Лавка 1");
    expect(screen.queryByText("Отменены")).toBeNull();
    fireEvent.click(screen.getByText("В работе"));
    expect(screen.queryByText("Лавка 1")).toBeNull();
    // Список добирает строки порциями — следующая приходит чуть позже.
    expect(await screen.findByText("Лавка 2")).toBeTruthy();
    expect(await screen.findByText("Лавка 3")).toBeTruthy();

    fireEvent.click(screen.getByText("Новые"));
    expect(screen.queryByText("Лавка 2")).toBeNull();
    act(() => { client.setQueryData(["myOrders"], [order(1, "processing", "1", at(0, 9)), order(2, "delivered", "1", at(0, 8))]); });
    expect(await screen.findByText("Лавка 1")).toBeTruthy();
    expect(await screen.findByText("Лавка 2")).toBeTruthy();
  });

  it("сбой связи — не «заказов пока нет»; пусто — так и сказано; новый заказ — одна дверь", async () => {
    api.getMyOrders.mockRejectedValueOnce(new Error("Network Error"));
    const first = show();
    expect(await screen.findByText("Не удалось загрузить заказы")).toBeTruthy();
    expect(screen.queryByText("Заказов пока нет")).toBeNull();
    first.unmount();
    show();
    expect(await screen.findByText("Заказов пока нет")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Новый заказ"));
    expect(mockRouter.push).toHaveBeenCalledWith("/order/new");
  });
});

describe("очередь с телефона", () => {
  it("видно, какой заказ застрял: магазин, сумма, причина; отвергнутый можно повторить и убрать", async () => {
    const retry = jest.fn(async () => false); const remove = jest.fn(async () => {});
    useOfflineStore.setState({ retry, remove, syncAll: jest.fn(async () => ({ synced: 0, failed: 0 })), orders: [queued({}), queued({ id: "q2", shopName: "Оила", status: "failed", retryable: false, error: "Магазин в архиве" })] } as never);
    const alert = jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => { buttons?.[1]?.onPress?.(); });
    const { container } = show();
    expect(await screen.findByText("2 заказа не отправлены")).toBeTruthy();
    expect(screen.getByText("Ожидает отправки")).toBeTruthy();
    expect(screen.getByText("Магазин в архиве")).toBeTruthy();
    expect(flat(container)).toContain("24000сум");
    // Рядом с очередью «заказов пока нет» — неправда.
    await waitFor(() => expect(api.getMyOrders).toHaveBeenCalled());
    expect(screen.queryByText("Заказов пока нет")).toBeNull();
    // У того, что уйдёт само, кнопок нет.
    expect(screen.getAllByText("Повторить")).toHaveLength(1);
    fireEvent.click(screen.getByText("Повторить"));
    await waitFor(() => expect(retry).toHaveBeenCalledWith("q2"));
    fireEvent.click(screen.getByText("Удалить из очереди"));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("q2"));
    expect(alert).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it("чужая запись на общем телефоне не показана", async () => {
    useOfflineStore.setState({ syncAll: jest.fn(async () => ({ synced: 0, failed: 0 })), orders: [queued({ ownerId: 77 })] } as never);
    show();
    expect(await screen.findByText("Заказов пока нет")).toBeTruthy();
    expect(screen.queryByText(/не отправлен/)).toBeNull();
  });
});
