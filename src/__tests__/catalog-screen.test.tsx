/**
 * Каталог ищет прямо в телефоне.
 *
 * Было: на каждую набранную букву — запрос; без связи поиск не работал вовсе;
 * товар, найденный сервером по штрих-коду, экран сам же и прятал; категории
 * без связи пропадали.
 */
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../components/SecureImage", () => ({ SecureImage: () => null }));
jest.mock("../api", () => ({ API_BASE: "https://test.local", getProducts: jest.fn() }));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useFocusEffect: (cb: () => void | (() => void)) => { const { useEffect } = require("react"); useEffect(() => cb(), [cb]); },
}));

import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen } from "@testing-library/react";
import * as realApi from "../api";
import { saveOfflineCopy } from "../lib/offline-copy";
import { useCartStore } from "../store/cart";
import Catalog from "../../app/(tabs)/catalog";
import { flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const getProducts = (realApi as unknown as { getProducts: jest.Mock }).getProducts;
const VODA = { id: 1, name: "Вода 0,5", code: "V-1", barcode: "4780000000017", category: "Напитки", unitPrice: "3000", basePrice: "3000", unit: "pcs", available: "3" };
const CHAY = { id: 2, name: "Чай", code: "C-1", barcode: null, category: "Бакалея", unitPrice: "9000", basePrice: "9000", unit: "pcs", available: "8" };
const names = () => [VODA, CHAY].map(p => p.name).filter(n => screen.queryByText(n));
const type = async (value: string) => { await act(async () => { fireEvent.change(screen.getByPlaceholderText("Поиск товаров…"), { target: { value } }); }); };

beforeEach(async () => {
  await AsyncStorage.clear();
  signIn("agent");
  useCartStore.setState({ carts: {} });
  getProducts.mockReset().mockResolvedValue([VODA, CHAY]);
});

it("ищет по названию, артикулу и штрих-коду — без единого лишнего запроса", async () => {
  showScreen(<Catalog />);
  await screen.findByText("Чай");
  for (const [typed, found] of [["вод", ["Вода 0,5"]], ["c-1", ["Чай"]], ["4780000000017", ["Вода 0,5"]], [" чай ", ["Чай"]], ["", ["Вода 0,5", "Чай"]]] as const) {
    await type(typed);
    expect([typed, names()]).toEqual([typed, [...found]]);
  }
  await settle(400);
  expect(getProducts).toHaveBeenCalledTimes(1);
});

it("категории — из самих товаров, по алфавиту", async () => {
  showScreen(<Catalog />);
  await screen.findByText("Чай");
  fireEvent.click(screen.getByText("Бакалея"));
  expect(names()).toEqual(["Чай"]);
});

it("без связи: отложенный каталог, сказано от какого времени, поиск и категории на месте", async () => {
  await saveOfflineCopy("products", 1, [VODA, CHAY], "shop0");
  getProducts.mockRejectedValue(new Error("Network Error"));
  showScreen(<Catalog />);
  expect(await screen.findByTestId("stale-note")).toBeTruthy();
  await type("вода");
  expect(names()).toEqual(["Вода 0,5"]);
  await type("");
  fireEvent.click(screen.getByText("Напитки"));
  expect(names()).toEqual(["Вода 0,5"]);
});

it("показать нечего — ошибка и повтор, а не «Каталог пуст»", async () => {
  getProducts.mockRejectedValue(new Error("Network Error"));
  showScreen(<Catalog />);
  await screen.findByText("Ошибка загрузки");
  expect(screen.queryByText("Каталог пуст")).toBeNull();
  getProducts.mockResolvedValue([VODA]);
  fireEvent.click(screen.getByText("Повторить"));
  expect(await screen.findByText("Вода 0,5")).toBeTruthy();
});

it("плюс не набирает больше остатка", async () => {
  getProducts.mockResolvedValue([VODA]);
  showScreen(<Catalog />);
  fireEvent.click(await screen.findByLabelText("В корзину"));
  for (let i = 0; i < 5; i++) fireEvent.click(screen.getByLabelText("Больше"));
  expect(flat(screen.getByTestId("cart-bar"))).toContain("Взаказе:1товар9000сум");
});
