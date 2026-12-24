/**
 * Экран товара — app/product/[id].tsx.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * Товар открывался нижним листом поверх каталога. Владелец дважды присылал
 * снимок, где кнопка «Добавить в заказ» лежала под системной панелью; потом
 * попросил сделать «как магазины» — отдельный экран с большой фотографией и
 * всеми сведениями. Сервер их отдаёт давно (штрих-код, упаковка, вес,
 * описание), телефон не показывал ни одного.
 *
 * Здесь проверяется то, что ломается молча:
 *   · кнопка стоит ВНЕ прокрутки — иначе её снова унесёт за нижний край;
 *   · нулевой остаток гасит кнопку, а не отправляет заказ в отказ;
 *   · «плюс» не считает выше остатка, и выбранное количество ложится в ту же
 *     корзину, что у каталога: раньше каждый товар уходил отдельным заказом;
 *   · сведения с сервера действительно напечатаны;
 *   · без связи экран берёт копию каталога с диска, как и вкладка каталога;
 *   · каталог ведёт на этот экран, маршрут заявлен, а старый лист не вернулся.
 */
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  selectionAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 48, left: 0, right: 0 }),
}));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../components/SecureImage", () => ({ SecureImage: () => null }));

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockRouteParams: Record<string, string> = { id: "1" };
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockRouteParams,
  router: { back: mockBack, push: mockPush },
  useRouter: () => ({ back: mockBack, push: mockPush, replace: jest.fn() }),
}));

jest.mock("../api", () => ({
  getProducts: jest.fn(async () => []),
}));

import React from "react";
import fs from "node:fs";
import path from "node:path";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as api from "../api";
import { saveOfflineCopy } from "../lib/offline-copy";
import { useAuthStore } from "../store/auth";
import { myCartLines, useCartStore } from "../store/cart";
import type { Product } from "../api";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.resolve(ROOT, rel), "utf8");

const product = (over: Partial<Product> = {}): Product => ({
  id: 1,
  name: "E L I F OK УНИВЕРСАЛ 72% 1 L",
  code: "A53",
  barcode: "4780000000001",
  category: "Бытовая химия",
  unitPrice: "9500",
  available: "5",
  unit: "pcs",
  photoUrl: null,
  packSize: "12.00",
  packLabel: "блок",
  unitWeight: "1.100",
  description: "Универсальное средство, подходит для любых поверхностей.",
  ...over,
});

const getProducts = api.getProducts as jest.Mock;

async function show(over: Partial<Product> = {}) {
  getProducts.mockResolvedValue([product(over)]);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const Screen = require("../../app/product/[id]").default;
  render(<QueryClientProvider client={qc}><Screen /></QueryClientProvider>);
  await screen.findByRole("heading", { name: product(over).name });
}

// Первый require экрана на полном наборе занимает секунды (шрифты, иконки,
// навигация под нагрузкой других воркеров): греем модуль до тестов, иначе
// первый из них упирался в 5-секундный предел jest.
beforeAll(() => { require("../../app/product/[id]"); }, 30_000);

beforeEach(() => {
  mockPush.mockReset(); mockBack.mockReset();
  mockRouteParams = { id: "1" };
  getProducts.mockReset();
  useAuthStore.setState({ user: { id: 1, name: "Агент", role: "agent" } as never });
  useCartStore.setState({ carts: {} });
});

describe("кнопку видно при любом содержимом", () => {
  it("количество и кнопка стоят вне прокручиваемой части", async () => {
    await show();
    const moving = screen.getByTestId("product-photo").parentElement!;
    expect(moving.contains(screen.getByRole("heading", { name: product().name }))).toBe(true);
    for (const id of ["qty", "product-add"]) expect(moving.contains(screen.getByTestId(id))).toBe(false);
    // Низ отбит от системной панели тем же помощником, что и остальные экраны.
    expect(read("app/product/[id].tsx")).toContain("paddingBottom: safeBottomPadding(insets.bottom)");
  });
});

describe("название не закрывает фотографию", () => {
  // Жалоба клиентов 22.12.2026: крупное название лежало поверх упаковки.
  // Нарочная поломка: вернуть подпись внутрь блока с фотографией.
  it("название и артикул стоят под снимком, а не на нём", async () => {
    await show();
    const photo = screen.getByTestId("product-photo");
    for (const text of [screen.getByRole("heading", { name: product().name }), screen.getByText(/арт\. A53/)]) {
      expect(photo.contains(text)).toBe(false);
      expect(photo.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
});

describe("нулевой остаток", () => {
  it("кнопка говорит «Нет в наличии» и никуда не ведёт", async () => {
    await show({ available: "0" });
    // Дважды: значок на фотографии и сама кнопка. Ждём, а не берём сразу:
    // на полном наборе имя товара успевало отрисоваться раньше остатка.
    await waitFor(() => expect(screen.getAllByText("Нет в наличии")).toHaveLength(2));
    const labels = screen.getAllByText("Нет в наличии");
    expect(screen.queryByText(/В заказ/)).toBeNull();
    fireEvent.click(labels[labels.length - 1]);
    expect(mockPush).not.toHaveBeenCalled();
  });
});

describe("остаток есть", () => {
  it("«плюс» считает до остатка и не выше, итог на кнопке растёт", async () => {
    await show({ available: "2" });
    const plus = screen.getByLabelText("Больше");
    expect(screen.getByText(/В заказ · 9 500/)).toBeTruthy();
    fireEvent.click(plus);
    fireEvent.click(plus);
    fireEvent.click(plus);
    expect(screen.getByTestId("qty-value").textContent).toBe("2");
    expect(screen.getByText(/В заказ · 19 000/)).toBeTruthy();
  });

  it("выбранное ложится в общую корзину к остальному, и оформляют всё сразу", async () => {
    useCartStore.getState().add({ id: 7, name: "Вода", unitPrice: "3000", available: "9" }, 2);
    await show({ available: "5" });
    fireEvent.click(screen.getByLabelText("Больше"));
    fireEvent.click(screen.getByLabelText("Больше"));
    fireEvent.click(screen.getByTestId("product-add"));
    expect(mockPush).not.toHaveBeenCalled();
    expect(myCartLines().map(l => [l.productId, l.quantity])).toEqual([[7, "2"], [1, "3"]]);
    // Дальше плюс и минус правят уже корзину.
    fireEvent.click(screen.getByLabelText("Больше"));
    expect(myCartLines()[1].quantity).toBe("4");
    fireEvent.click(screen.getByText("Оформить · 2 товара"));
    expect(mockPush.mock.calls).toEqual([[{ pathname: "/order/new", params: { fromCart: "1" } }]]);
  });

  it("минус на последней штуке убирает товар из заказа", async () => {
    await show();
    fireEvent.click(screen.getByTestId("product-add"));
    fireEvent.click(screen.getByLabelText("Меньше"));
    expect(myCartLines()).toEqual([]);
    expect(screen.getByText(/В заказ · 9 500/)).toBeTruthy();
  });

  it("сорок ящиков набирают числом: больше остатка не пускает, упаковка прибавляется одним нажатием", async () => {
    await show({ available: "200" });
    fireEvent.click(screen.getByTestId("qty-value"));
    const field = screen.getByTestId("amount-input");
    fireEvent.change(field, { target: { value: "300" } });
    expect(screen.getByText("На складе только 200 шт")).toBeTruthy();
    fireEvent.click(screen.getByTestId("amount-save"));
    expect(myCartLines()).toEqual([]);
    // Мусор в поле не попадает.
    fireEvent.change(field, { target: { value: "4а" } });
    expect((field as HTMLInputElement).value).toBe("300");
    fireEvent.change(field, { target: { value: "40" } });
    fireEvent.click(screen.getByTestId("amount-pack"));
    expect((field as HTMLInputElement).value).toBe("52");
    fireEvent.click(screen.getByTestId("amount-save"));
    expect(myCartLines()[0]).toMatchObject({ productId: 1, quantity: "52" });
  });
});

describe("сведения с сервера напечатаны", () => {
  it("штрих-код, категория, упаковка, вес, описание", async () => {
    await show();
    expect(screen.getByText("4780000000001")).toBeTruthy();
    expect(screen.getAllByText(/Бытовая химия/).length).toBeGreaterThan(0);
    expect(screen.getByText("12 шт · блок")).toBeTruthy();
    expect(screen.getByText("1,1 кг")).toBeTruthy();
    expect(screen.getByText("Универсальное средство, подходит для любых поверхностей.")).toBeTruthy();
  });

  it("пустые поля не печатают пустых строк", async () => {
    await show({ code: undefined, barcode: null, category: undefined, packSize: null, unitWeight: "0.000", description: null });
    expect(screen.queryByText("Штрих-код")).toBeNull();
    expect(screen.queryByText("Упаковка")).toBeNull();
    expect(screen.queryByText("Описание")).toBeNull();
    expect(screen.getByText("Сведения о товаре не заполнены")).toBeTruthy();
  });
});

describe("без связи", () => {
  it("товар берётся из копии каталога на диске", async () => {
    useAuthStore.setState({ user: { id: 1, name: "Агент", role: "agent" } as never });
    await saveOfflineCopy("products", 1, [product({ name: "Из кэша", basePrice: "9500" })], "shop0");
    getProducts.mockRejectedValue(new Error("Network request failed"));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    const Screen = require("../../app/product/[id]").default;
    await act(async () => {
      render(<QueryClientProvider client={qc}><Screen /></QueryClientProvider>);
    });
    await screen.findByRole("heading", { name: "Из кэша" });
    // Остаток вчерашний — об этом сказано рядом с ценой.
    expect(screen.getByTestId("stale-note")).toBeTruthy();
    await AsyncStorage.clear();
  });

  it("копии нет — ошибка словами, повтор и стрелка назад, а не вечная заставка", async () => {
    await AsyncStorage.clear();
    getProducts.mockRejectedValue(new Error("Network Error"));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    const Screen = require("../../app/product/[id]").default;
    render(<QueryClientProvider client={qc}><Screen /></QueryClientProvider>);
    await waitFor(() => expect(screen.getByText("Ошибка загрузки")).toBeTruthy());
    fireEvent.click(screen.getByLabelText("Назад"));
    expect(mockBack).toHaveBeenCalled();
    getProducts.mockResolvedValue([product()]);
    fireEvent.click(screen.getByText("Повторить"));
    await screen.findByRole("heading", { name: product().name });
  });
});

describe("проводка", () => {
  it("каталог ведёт на экран товара, старый лист не вернулся", () => {
    const src = read("app/(tabs)/catalog.tsx");
    expect(src).toContain("router.push(`/product/${p.id}`)");
    expect(src).not.toContain("ProductDetail");
  });

  it("маршрут заявлен без системной шапки", () => {
    expect(read("app/_layout.tsx")).toContain('<Stack.Screen name="product/[id]" options={{ headerShown: false }} />');
  });

  it("новый заказ читает количество из параметров", () => {
    const src = read("app/order/new.tsx");
    expect(src).toContain("productQty?: string");
    expect(src).toContain("Number(params.productQty)");
  });

  it("строка сведений — общая деталь, своей у экрана нет", () => {
    expect(read("app/shop/[id].tsx")).not.toContain("function InfoRow(");
    expect(read("app/product/[id].tsx")).toContain('from "../../src/components/kit/FactRow"');
  });
});
