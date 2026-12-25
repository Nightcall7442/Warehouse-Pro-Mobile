/**
 * Заказ на новую точку: «Новый заказ» → «+» → анкета → товары → «Подтвердить».
 *
 * Так агенты и берут первый заказ у прилавка. Было: магазин создавался, а
 * человек возвращался в прежний список и искал там то, что только что набрал.
 * Экраны здесь настоящие, переход между ними — как в приложении: анкета лежит
 * поверх заказа, а не вместо него.
 *
 * Нарочные поломки: не отдавать магазин заказу — падает первая; отдавать и тем,
 * кто ушёл, — «не дождался»; брать оставшийся от прежнего заказа — «чужой».
 */
const mockStack: { open: (href: string) => void; back: () => void } = { open: () => {}, back: () => {} };
const mockGuard: { ask: ((e: unknown) => void) | null } = { ask: null };
jest.mock("expo-router", () => {
  const { createContext, use, useEffect } = require("react");
  const Page = createContext({ params: {}, focused: true });
  const router = { push: (href: string) => mockStack.open(href), replace: jest.fn(), navigate: jest.fn(), back: () => mockStack.back() };
  return {
    Page, router, useRouter: () => router, usePathname: () => "/",
    useLocalSearchParams: () => use(Page).params,
    useFocusEffect: (cb: () => void | (() => void)) => {
      const { focused } = use(Page);
      useEffect(() => (focused ? cb() : undefined), [focused, cb]);
    },
  };
});
jest.mock("expo-router/react-navigation", () => ({
  useNavigation: () => ({ setOptions: jest.fn(), dispatch: jest.fn() }),
  usePreventRemove: (_dirty: boolean, ask: (e: unknown) => void) => { mockGuard.ask = ask; },
}));
jest.mock("expo-camera", () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: true }, jest.fn()] }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../components/SecureImage", () => ({ SecureImage: () => null }));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../store/recentShops", () => ({ getRecentShopIds: jest.fn(async () => []), addRecentShop: jest.fn(async () => {}) }));
jest.mock("../api", () => ({
  API_BASE: "https://test.local", createOrder: jest.fn(), createShop: jest.fn(), uploadFile: jest.fn(), getTerritories: jest.fn(async () => []),
  getProducts: jest.fn(), getAvailableShops: jest.fn(), getRepeatDraft: jest.fn(async () => null), getAgentsList: jest.fn(async () => []),
}));

import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import NewOrderScreen from "../../app/order/new";
import NewShopScreen from "../../app/shop/new";
import { handShop, takeShop } from "../lib/made-shop";
import { useCartStore } from "../store/cart";
import { useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";
import { useToastStore } from "../store/toast";
import { useVisitQueue } from "../store/visit-queue";
import { settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const { Page } = require("expo-router") as { Page: React.Context<{ params: Record<string, string>; focused: boolean }> };
const api = require("../api") as Record<"createOrder" | "createShop" | "getProducts" | "getAvailableShops", jest.Mock>;
const SOK = { id: 2, name: "Сок", unitPrice: "12000.00", basePrice: "12000.00", unit: "pcs", available: "40.000" };
const LAVKA = { id: 5, name: "Лавка", city: "Хива" };
const noNet = () => Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });

/** Заказ внизу, анкета поверх него; «назад» убирает верхнюю. */
function App() {
  const [form, setForm] = useState<string | null>(null);
  useEffect(() => {
    mockStack.open = href => { if (href.startsWith("/shop/new")) setForm(href); };
    mockStack.back = () => setForm(null);
  }, []);
  const params = Object.fromEntries(new URLSearchParams(form?.split("?")[1] ?? ""));
  return (
    <>
      <Page value={{ params: {}, focused: form === null }}><NewOrderScreen /></Page>
      {form !== null ? <Page value={{ params, focused: true }}><NewShopScreen /></Page> : null}
    </>
  );
}
const top = () => ["shop", "goods", "check"].find(s => { const layer = screen.queryByTestId(`order-${s}`); return layer && layer.firstElementChild?.getAttribute("aria-hidden") !== "true"; });
async function openForm(name: string) {
  fireEvent.click(await screen.findByLabelText("Новый магазин"));
  fireEvent.change(await screen.findByTestId("shop-name"), { target: { value: name } });
}
const create = async () => { fireEvent.click(screen.getByTestId("shop-create")); await settle(); };
async function finish() {
  fireEvent.click(await screen.findByTestId("add-2"));
  fireEvent.click(screen.getByTestId("picker-done"));
  await settle();
  fireEvent.click(screen.getByTestId("order-submit"));
  await settle();
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  takeShop();
  signIn("agent");
  useCartStore.setState({ carts: {} });
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  useVisitQueue.setState({ actions: [], loaded: true, syncing: false });
  useShopQueue.setState({ shops: [], loaded: true, syncing: false });
  useToastStore.setState({ toast: null } as never);
  api.getProducts.mockReset().mockResolvedValue([SOK]);
  api.getAvailableShops.mockReset().mockResolvedValue([LAVKA]);
  api.createShop.mockReset().mockResolvedValue({ id: 77 });
  api.createOrder.mockReset().mockResolvedValue({ id: 900, total: 12000 });
});

it.each(["agent", "ceo"])("%s: магазин создан — заказ сразу на него, и уходит с его номером", async role => {
  signIn(role);
  showScreen(<App />);
  await openForm("Хумо");
  await create();
  // Анкета закрылась, и заказ уже на товарах — в список магазинов не возвращали.
  expect(screen.queryByTestId("shop-create")).toBeNull();
  expect(top()).toBe("goods");
  expect(screen.getByTestId("order-goods").textContent).toContain("Хумо");
  await finish();
  expect(api.createOrder.mock.calls[0][0]).toMatchObject({ shopId: 77, items: [{ productId: 2, quantity: 1 }] });
});

it("связи нет: магазин и заказ ждут на телефоне, а вернулась — уходят один за другим", async () => {
  api.createShop.mockRejectedValue(noNet());
  api.createOrder.mockRejectedValue(noNet());
  showScreen(<App />);
  await openForm("Хумо");
  await create();
  expect(top()).toBe("goods");
  await finish();
  const [waiting] = useOfflineStore.getState().orders;
  expect(waiting).toMatchObject({ shopName: "Хумо", synced: false });
  expect(waiting.input.shopId).toBeLessThan(0);
  expect(useShopQueue.getState().shops).toHaveLength(1);

  api.createShop.mockResolvedValue({ id: 78 });
  api.createOrder.mockResolvedValue({ id: 901, total: 12000 });
  await act(async () => { await useShopQueue.getState().sync({ now: true }); await useOfflineStore.getState().syncAll({ now: true }); });
  expect(api.createOrder.mock.calls.at(-1)![0]).toMatchObject({ shopId: 78 });
  expect(useShopQueue.getState().shops).toEqual([]);
});

it("передумал заводить — заказ стоит, где стоял", async () => {
  showScreen(<App />);
  await openForm("Хумо");
  act(() => mockStack.back());
  await settle();
  expect(top()).toBe("shop");
  fireEvent.click(screen.getByTestId("order-shop-5"));
  expect(top()).toBe("goods");
});

it("не дождался ответа и взял другой магазин — заказ остаётся на нём", async () => {
  let reply: (made: { id: number }) => void = () => {};
  api.createShop.mockReturnValue(new Promise(resolve => { reply = resolve; }));
  showScreen(<App />);
  await openForm("Хумо");
  await create();
  act(() => mockStack.back());
  await settle();
  fireEvent.click(screen.getByTestId("order-shop-5"));
  await act(async () => { reply({ id: 77 }); });
  await settle();
  await finish();
  expect(api.createOrder.mock.calls[0][0]).toMatchObject({ shopId: 5 });
});

it("оставшийся от прежнего заказа — чужой: новый заказ начинается с выбора", async () => {
  handShop({ id: 77, name: "Хумо" });
  showScreen(<App />);
  await waitFor(() => expect(screen.getByTestId("order-shop-5")).toBeTruthy());
  expect(top()).toBe("shop");
});
