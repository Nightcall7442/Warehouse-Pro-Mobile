/**
 * Каталог ищет прямо в телефоне.
 *
 * Было: на каждую набранную букву — запрос; без связи поиск не работал вовсе;
 * товар, найденный сервером по штрих-коду, экран сам же и прятал; категории
 * без связи пропадали.
 */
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
import { myCartLines, useCartStore } from "../store/cart";
import { useGoodsView } from "../store/goods-view";
import Catalog from "../../app/(tabs)/catalog";
import { flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const getProducts = (realApi as unknown as { getProducts: jest.Mock }).getProducts;
const VODA = { id: 1, name: "Вода 0,5", code: "V-1", barcode: "4780000000017", category: "Напитки", unitPrice: "3000", basePrice: "3000", unit: "pcs", available: "3" };
const CHAY = { id: 2, name: "Чай", code: "C-1", barcode: null, category: "Бакалея", unitPrice: "9000", basePrice: "9000", unit: "pcs", available: "8" };
const names = () => [VODA, CHAY].map(p => p.name).filter(n => screen.queryByText(n));
const type = async (value: string) => { await act(async () => { fireEvent.change(screen.getByTestId("catalog-search"), { target: { value } }); }); };

beforeEach(async () => {
  await AsyncStorage.clear();
  signIn("agent");
  useCartStore.setState({ carts: {} });
  useGoodsView.setState({ view: "tiles" });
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

it("категории — из самих товаров; нажатая второй раз снимает отбор", async () => {
  showScreen(<Catalog />);
  await screen.findByText("Чай");
  fireEvent.click(screen.getByText("Бакалея"));
  expect(names()).toEqual(["Чай"]);
  fireEvent.click(screen.getByText("Бакалея"));
  expect(names()).toEqual(["Вода 0,5", "Чай"]);
});

it("выбранной категории в новом каталоге больше нет — видно всё, а не пусто", async () => {
  const { client } = showScreen(<Catalog />);
  await screen.findByText("Чай");
  fireEvent.click(screen.getByText("Бакалея"));
  getProducts.mockResolvedValue([VODA]);
  await act(async () => { await client.refetchQueries({ queryKey: ["products"] }); });
  await settle(0);
  expect(names()).toEqual(["Вода 0,5"]);
});

it("одной категории мало для отбора: фишек нет", async () => {
  getProducts.mockResolvedValue([{ ...VODA, category: null }]);
  showScreen(<Catalog />);
  await screen.findByText("Вода 0,5");
  expect(screen.queryByTestId("catalog-chip-all")).toBeNull();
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

it("сорок штук набирают числом; ноль убирает товар из заказа", async () => {
  getProducts.mockResolvedValue([{ ...VODA, available: "50" }]);
  showScreen(<Catalog />);
  fireEvent.click(await screen.findByTestId("add-1"));
  fireEvent.click(screen.getByTestId("amount-1"));
  const field = () => screen.getByTestId("amount-input") as HTMLInputElement;
  expect(field().value).toBe("1");
  fireEvent.change(field(), { target: { value: "40" } });
  // Товар в заказе уже есть — число правят, а не кладут второй раз.
  fireEvent.click(screen.getByText("Готово · 120 000 сум"));
  expect(myCartLines()).toEqual([expect.objectContaining({ productId: 1, quantity: "40" })]);
  await settle(400);
  // Второе открытие — с нынешним числом, а не с тем, что набирали тогда.
  fireEvent.click(screen.getByLabelText("Больше: Вода 0,5"));
  fireEvent.click(screen.getByTestId("amount-1"));
  expect(field().value).toBe("41");
  fireEvent.change(field(), { target: { value: "0" } });
  fireEvent.click(screen.getByText("Убрать из заказа"));
  expect(myCartLines()).toEqual([]);
});

it("плиткой или списком — выбор помнится, набранное не теряется", async () => {
  showScreen(<Catalog />);
  fireEvent.click(await screen.findByTestId("add-2"));
  fireEvent.click(screen.getByLabelText("Показать списком"));
  expect(screen.getByLabelText("Показать плиткой")).toBeTruthy();
  expect(names()).toEqual(["Вода 0,5", "Чай"]);
  expect(screen.getByTestId("amount-2").textContent).toBe("1");
  await settle(0);
  // «Приложение запустили снова»: выбор читается с диска.
  let again!: typeof useGoodsView;
  jest.isolateModules(() => {
    jest.doMock("@react-native-async-storage/async-storage", () => ({ __esModule: true, default: AsyncStorage }));
    again = (require("../store/goods-view") as { useGoodsView: typeof useGoodsView }).useGoodsView;
  });
  await settle(0);
  expect(again.getState().view).toBe("rows");
});

it("чего нет на складе, набрать нельзя — и сказано почему", async () => {
  getProducts.mockResolvedValue([{ ...VODA, available: "0" }]);
  showScreen(<Catalog />);
  await screen.findByText("Нет на складе");
  expect(screen.queryByTestId("add-1")).toBeNull();
});

it("плюс не набирает больше остатка", async () => {
  getProducts.mockResolvedValue([VODA]);
  showScreen(<Catalog />);
  fireEvent.click(await screen.findByLabelText("В заказ: Вода 0,5"));
  for (let i = 0; i < 5; i++) fireEvent.click(screen.getByLabelText("Больше: Вода 0,5"));
  expect(flat(screen.getByTestId("cart-bar"))).toContain("1товар9000сум");
});
