/**
 * Липкие заголовки списка не выкидывают из приложения.
 *
 * ── Что было ──────────────────────────────────────────────────────────
 *
 * «APK выкидывает директора»: на Android приложение закрывалось целиком, как
 * только на вкладку «Заказы» приезжал список. FlatList там сам включает
 * отсечение строк за краем экрана, а с первым липким заголовком React Native
 * выключает его на ходу — и теряет только что вставленные строки. Ни тесты, ни
 * браузер этого не видят: отсечение есть только у телефона. Поэтому стережётся
 * само свойство: оно одно и то же до списка, со списком и после него.
 *
 * Нарочные поломки: убрать removeClippedSubviews из useStickyHeads — падают
 * «свойство не меняется» и «вместе»; написать stickyHeaderIndices в экране
 * руками — падает «только через useStickyHeads».
 */
const mockSeen: { sticky: readonly number[] | undefined; clip: unknown; rows: number }[] = [];
jest.mock("react-native-reanimated", () => {
  const real = jest.requireActual("../__mocks__/react-native-reanimated");
  const { forwardRef, createElement } = require("react");
  const FlatList = forwardRef(function Spy(props: { stickyHeaderIndices?: number[]; removeClippedSubviews?: boolean; data?: unknown[] }, ref: unknown) {
    mockSeen.push({ sticky: props.stickyHeaderIndices, clip: props.removeClippedSubviews, rows: props.data?.length ?? 0 });
    return createElement(real.default.FlatList, { ...props, ref });
  });
  return { ...real, __esModule: true, default: { ...real.default, FlatList } };
});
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
jest.mock("../api", () => ({ getMyOrders: jest.fn(async () => []), createOrder: jest.fn(), createShop: jest.fn(), getCompanyOrders: jest.fn(), getOrderCounts: jest.fn(async () => ({})), setOrderStatus: jest.fn() }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import React from "react";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";
import { renderHook, screen } from "@testing-library/react";
import OrdersScreen from "../../app/(tabs)/orders";
import { showScreen, signIn } from "../__mocks__/screen-doubles";
import { useStickyHeads } from "../hooks/useStickyHeads";
import { useLangStore } from "../i18n";

const api = require("../api") as Record<string, jest.Mock>;
const ROOT = join(__dirname, "..", "..");
const sources = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return name.startsWith("__") ? [] : sources(path);
  return /\.tsx?$/.test(name) ? [path] : [];
});
const order = (id: number, over: object = {}) => ({
  id, orderNumber: `ЗК-${id}`, status: "new", total: "100000", createdAt: new Date().toISOString(), shopId: id, shopName: `Лавка ${id}`,
  agentName: "Азиз", courierName: null, paymentMethod: "cash", deliveryStatus: null, ...over,
});

beforeEach(() => {
  mockSeen.length = 0;
  useLangStore.setState({ lang: "ru" });
});

it("номера заголовков — со сдвигом на шапку списка, отсечение выключено вместе с ними", () => {
  const rows = [{ type: "day" }, { type: "order" }, { type: "order" }, { type: "day" }, { type: "order" }];
  expect(renderHook(() => useStickyHeads(rows, "day")).result.current).toEqual({ stickyHeaderIndices: [1, 4], removeClippedSubviews: false });
  expect(renderHook(() => useStickyHeads<{ type: string }>([], "day")).result.current).toEqual({ stickyHeaderIndices: [], removeClippedSubviews: false });
});

it.each([
  ["ceo", "getCompanyOrders", { data: [order(1), order(2)], total: 2 }],
  ["operator", "getCompanyOrders", { data: [order(1), order(2)], total: 2 }],
  ["agent", "getMyOrders", [order(1), order(2)]],
])("%s: список приехал позже экрана — свойство не меняется", async (role, call, answer) => {
  signIn(role);
  api[call].mockResolvedValue(answer);
  showScreen(<OrdersScreen />);
  expect(await screen.findByText("Лавка 1")).toBeTruthy();
  // Экран и правда прошёл через пустой список: иначе проверять было бы нечего.
  expect(mockSeen[0]).toMatchObject({ rows: 0, sticky: [] });
  expect(mockSeen.at(-1)).toMatchObject({ rows: 3, sticky: [1] });
  expect(new Set(mockSeen.map(s => s.clip))).toEqual(new Set([false]));
});

it("липкие заголовки ставятся только через useStickyHeads", () => {
  const bare = [...sources(join(ROOT, "src")), ...sources(join(ROOT, "app"))]
    .filter(f => /stickyHeaderIndices|stickySectionHeadersEnabled/.test(readFileSync(f, "utf8")))
    .map(f => relative(ROOT, f).replace(/\\/g, "/"));
  expect(bare).toEqual(["src/hooks/useStickyHeads.ts"]);
});
