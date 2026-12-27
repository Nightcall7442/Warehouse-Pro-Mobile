/**
 * Заказ оформляет директор: за кем числится продажа.
 *
 * Было: на сайте директор выбирает, кому засчитать заказ, а с телефона всё
 * уходило на него самого — агент магазина оставался без продажи и комиссии.
 *
 * Нарочные поломки: не послать agentId — падает «засчитано агенту»; показать
 * поле агенту — «агент продаёт за себя»; забыть выбранного в черновике или в
 * очереди — «черновик» и «не ушёл сразу».
 */
const mockRouteParams: Record<string, string> = {};
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => {
  const { useEffect } = require("react");
  return {
    useRouter: () => mockRouter, useLocalSearchParams: () => mockRouteParams, usePathname: () => "/",
    useFocusEffect: (effect: () => (() => void) | void) => useEffect(effect, [effect]),
  };
});
jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  createOrder: jest.fn(), getProducts: jest.fn(), getAvailableShops: jest.fn(), getRepeatDraft: jest.fn(async () => null), getAgentsList: jest.fn(),
}));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../store/recentShops", () => ({ getRecentShopIds: jest.fn(async () => []), addRecentShop: jest.fn(async () => {}) }));

import React from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import NewOrderScreen from "../../app/order/new";
import UnsentScreen from "../../app/unsent";
import { saveOfflineCopy } from "../lib/offline-copy";
import { useCartStore } from "../store/cart";
import { useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";
import { useVisitQueue } from "../store/visit-queue";
import { settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const api = require("../api") as Record<"createOrder" | "getProducts" | "getAvailableShops" | "getAgentsList", jest.Mock>;
const SOK = { id: 2, name: "Сок", unitPrice: "12000.00", basePrice: "12000.00", unit: "pcs", available: "40.000" };
const RUSTAM = { id: 12, name: "Рустам Собиров" }, MADINA = { id: 13, name: "Мадина Юлдашева" };
const noNet = () => Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });

/** Заказ в «Лавку» с одним товаром — сразу на проверке. */
async function check(params: Record<string, string> = {}) {
  Object.assign(mockRouteParams, { shopId: "5", shopName: "Лавка", ...params });
  const shown = showScreen(<NewOrderScreen />);
  await settle();
  if (!params.fix && !params.keep) {
    fireEvent.click(screen.getByTestId("add-2"));
    fireEvent.click(screen.getByTestId("picker-done"));
  }
  await settle();
  return shown;
}
const field = () => screen.queryByTestId("order-seller")?.getAttribute("aria-label");
async function credit(name: string) {
  fireEvent.click(screen.getByTestId("order-seller"));
  fireEvent.click(await screen.findByRole("radio", { name: new RegExp(name) }));
  await settle(400);
}
const confirm = async () => { fireEvent.click(screen.getByTestId("order-submit")); await settle(); };
const sent = () => api.createOrder.mock.calls.at(-1)?.[0] as { agentId?: number };

let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  for (const k of Object.keys(mockRouteParams)) delete mockRouteParams[k];
  signIn("ceo", { name: "Бекзод Хасанов" });
  useCartStore.setState({ carts: {} });
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  useVisitQueue.setState({ actions: [], loaded: true, syncing: false });
  useShopQueue.setState({ shops: [], loaded: true, syncing: false });
  api.getProducts.mockReset().mockResolvedValue([SOK]);
  api.getAvailableShops.mockReset().mockResolvedValue([{ id: 5, name: "Лавка", city: "Хива", agentId: 13 }]);
  api.getAgentsList.mockReset().mockResolvedValue([RUSTAM, MADINA]);
  api.createOrder.mockReset().mockResolvedValue({ id: 900, total: 12000 });
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => alert.mockRestore());

it("директор берёт заказ: по умолчанию продажа его, выбрал агента — засчитано агенту", async () => {
  const first = await check();
  expect(field()).toBe("Продажа засчитывается: Бекзод Хасанов (вы)");
  await confirm();
  expect(sent().agentId).toBeUndefined();
  first.unmount();

  await check();
  await credit("Рустам");
  expect(field()).toBe("Продажа засчитывается: Рустам Собиров");
  await confirm();
  expect(sent()).toMatchObject({ shopId: 5, agentId: 12 });
  expect(mockRouter.back).toHaveBeenCalledTimes(2);
});

it("передумал — снова за ним", async () => {
  await check();
  await credit("Рустам");
  await credit("Бекзод");
  await confirm();
  expect(sent().agentId).toBeUndefined();
});

it("агент продаёт за себя: ни поля, ни запроса списка", async () => {
  signIn("agent");
  await check();
  expect(field()).toBeUndefined();
  expect(api.getAgentsList).not.toHaveBeenCalled();
  await confirm();
  expect(sent().agentId).toBeUndefined();
});

it.each(["список для заказа", "раздел «Магазины»"])("видно, кто ведёт этот магазин: говорит %s", async who => {
  const known = { id: 5, name: "Лавка", city: "Хива", agentId: 13 };
  if (who !== "список для заказа") api.getAvailableShops.mockResolvedValue([{ ...known, agentId: undefined }]);
  const shown = showScreen(<NewOrderScreen />);
  if (who !== "список для заказа") act(() => { shown.client.setQueryDefaults(["shops"], { gcTime: 60_000 }); shown.client.setQueryData(["shops"], [known]); });
  fireEvent.click(await screen.findByTestId("order-shop-5"));
  await settle();
  fireEvent.click(screen.getByTestId("add-2"));
  fireEvent.click(screen.getByTestId("picker-done"));
  await settle();
  fireEvent.click(screen.getByTestId("order-seller"));
  expect(await screen.findByRole("radio", { name: /Мадина.*Ведёт этот магазин/ })).toBeTruthy();
  expect(screen.queryByRole("radio", { name: /Рустам.*Ведёт/ })).toBeNull();
  shown.unmount();
});

it("без связи — список с прошлого раза; не было и его — заказ всё равно уходит", async () => {
  api.getAgentsList.mockRejectedValue(noNet());
  const bare = await check();
  expect(field()).toBeUndefined();
  // …но не молча: на кого запишется, сказано, и список можно спросить ещё раз.
  expect(screen.getByTestId("order-seller-lost").textContent).toContain("Продажа засчитается вам");
  await confirm();
  expect(api.createOrder).toHaveBeenCalledTimes(1);
  bare.unmount();

  await saveOfflineCopy("sellers", 1, [RUSTAM]);
  await check();
  await credit("Рустам");
  await confirm();
  expect(sent().agentId).toBe(12);
});

it("список не пришёл — «Повторить» спрашивает снова, и поле появляется", async () => {
  api.getAgentsList.mockRejectedValue(noNet());
  await check();
  const lost = screen.getByTestId("order-seller-lost").parentElement!;
  api.getAgentsList.mockResolvedValue([RUSTAM]);
  fireEvent.click(within(lost).getByLabelText("Повторить"));
  await settle();
  expect(screen.queryByTestId("order-seller-lost")).toBeNull();
  expect(field()).toBe("Продажа засчитывается: Бекзод Хасанов (вы)");
});

it("в фирме он один — ни поля, ни жалобы на список", async () => {
  api.getAgentsList.mockResolvedValue([]);
  await check();
  expect(field()).toBeUndefined();
  expect(screen.queryByTestId("order-seller-lost")).toBeNull();
});

it("не ушёл сразу — в очереди видно, за кем продажа, и «Исправить» её не теряет", async () => {
  api.createOrder.mockRejectedValue(noNet());
  const first = await check();
  await credit("Рустам");
  await confirm();
  first.unmount();
  // Связь вернулась, а товара уже нет: сервер заказ не принял.
  api.createOrder.mockRejectedValue(Object.assign(new Error("Недостаточно «Сок»"), { forHumans: true, serverRejected: true }));
  await act(async () => { await useOfflineStore.getState().syncAll({ now: true }); });
  const [stuck] = useOfflineStore.getState().orders;
  expect(stuck).toMatchObject({ sellerName: "Рустам Собиров", failure: "refused", input: { agentId: 12 } });

  const unsent = showScreen(<UnsentScreen />);
  fireEvent.click(screen.getByTestId(`queued-${stuck.id}`));
  expect(within(screen.getByTestId("queued-order")).getByText("Рустам Собиров")).toBeTruthy();
  unsent.unmount();

  // Список не пришёл — выбранный всё равно на месте.
  api.getAgentsList.mockRejectedValue(noNet());
  await AsyncStorage.clear();
  await check({ fix: stuck.id });
  expect(field()).toBe("Продажа засчитывается: Рустам Собиров");
  api.createOrder.mockResolvedValue({ id: 901, total: 12000 });
  await confirm();
  expect(sent().agentId).toBe(12);
});

it("черновик помнит, за кем продажа", async () => {
  const first = await check();
  await credit("Рустам");
  first.unmount();
  await settle();
  await check({ keep: "1" });
  const buttons = alert.mock.calls.at(-1)?.[2] as { text: string; onPress: () => void }[];
  await act(async () => { buttons.find(b => b.text === "Продолжить")!.onPress(); });
  await waitFor(() => expect(field()).toBe("Продажа засчитывается: Рустам Собиров"));
});
