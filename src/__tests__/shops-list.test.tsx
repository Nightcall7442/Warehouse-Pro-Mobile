/**
 * Вкладка «Магазины»: рядом, все, один район — и маршрут по ближайшим.
 *
 * Нарочные поломки: искать только внутри выбранного района — падает «поиск по
 * всем»; считать точку 0,0 настоящей — падает «без точки»; отдать картам
 * «долгота,широта» — падает «ссылка маршрута»; показать корзину всем — падает
 * «мерчандайзер».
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
jest.mock("../api", () => ({
  getMyShops: jest.fn(), getAvailableShops: jest.fn(), getMyWorkZones: jest.fn(),
  getShopLights: jest.fn(), createShop: jest.fn(), createOrder: jest.fn(),
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("expo-location", () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(), requestForegroundPermissionsAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(), getCurrentPositionAsync: jest.fn(),
  hasServicesEnabledAsync: async () => true, getProviderStatusAsync: async () => ({ locationServicesEnabled: true, networkAvailable: true }),
}));

import React from "react";
import { Linking } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ShopsScreen from "../../app/(tabs)/shops";
import type { Shop } from "../api";
import { useLangStore } from "../i18n";
import { useAuthStore } from "../store/auth";
import { useShopQueue } from "../store/shop-queue";
import { ROUTE_LIMIT, distanceText, routeAround, routeUrl, shopAreas, shopFinder, shopRows, legsKm } from "../lib/shop-list";

const api = require("../api") as Record<string, jest.Mock>;
const gps = require("expo-location") as Record<string, jest.Mock>;
const ME = { latitude: 41.55, longitude: 60.63 };
/** Магазин в dx километрах восточнее. */
const shop = (id: number, name: string, km: number | null, over: Partial<Shop> = {}): Shop => ({
  id, name, status: "active", district: "Ургенч", address: `ул. ${id}`, debt: "0",
  gpsLat: km === null ? null : String(ME.latitude), gpsLng: km === null ? null : String(ME.longitude + km / 83.2), ...over,
} as unknown as Shop);
const names = (rows: ReturnType<typeof shopRows>) => rows.map(r => (r.type === "head" ? `# ${r.title} ${r.count}` : r.shop.name));

describe("порядок списка", () => {
  const all = [shop(1, "Дальний", 7), shop(2, "Ближний", 0.4), shop(3, "Без точки", null, { district: "Хива" }), shop(4, "Нулевой", null, { gpsLat: "0", gpsLng: "0", district: "Хива" })];

  it("рядом: ближние первыми; без точки — отдельно и под своим именем, а не «самыми дальними»", () => {
    expect(names(shopRows(all, "near", "", ME))).toEqual(["# Рядом с вами 2", "Ближний", "Дальний", "# Без точки на карте 2", "Без точки", "Нулевой"]);
  });

  it("места нет — те же магазины по районам", () => {
    expect(names(shopRows(all, "near", "", null))).toEqual(["# Ургенч 2", "Ближний", "Дальний", "# Хива 2", "Без точки", "Нулевой"]);
  });

  it("поиск по всем магазинам, какой бы район ни стоял; телефон — по цифрам", () => {
    const list = [...all, shop(5, "Оила", 2, { phone: "+998 91 555-10-00" })];
    expect(names(shopRows(list, "area:Хива", "ближ", ME))).toEqual(["# Найдено 1", "Ближний"]);
    expect(shopFinder("91555")(list[4])).toBe(true);
    expect(shopFinder("91 555 10")(list[4])).toBe(true);
    // Две цифры есть в любом телефоне — по ним не ищем, а «ул. 5» это адрес.
    expect(names(shopRows(list, "all", "ул. 5", ME))).toEqual(["# Найдено 1", "Оила"]);
  });

  it("один район — только он, без своего же заголовка; скругление у первой и последней", () => {
    const rows = shopRows(all, "area:Хива", "", ME);
    expect(rows.map(r => r.type === "shop" && [r.shop.name, r.first, r.last])).toEqual([["Без точки", true, false], ["Нулевой", false, true]]);
    expect(shopAreas(all)).toEqual([{ name: "Ургенч", count: 2 }, { name: "Хива", count: 2 }]);
  });

  it("расстояние словами", () => {
    expect([0.002, 0.43, 0.996, 1.24, 9.96, 14.4].map(distanceText)).toEqual(["10 м", "430 м", "1,0 км", "1,2 км", "10 км", "14 км"]);
  });
});

describe("маршрут", () => {
  it("идёт от точки к ближайшей следующей, а не скачет через агента", () => {
    // По обе стороны: по расстоянию от меня вышло бы 1, −1.2, 2, −2.2 — туда-обратно.
    const way = routeAround([shop(1, "В1", 1), shop(2, "З1", -1.2), shop(3, "В2", 2), shop(4, "З2", -2.2)], ME, 5);
    expect(way.map(s => s.name)).toEqual(["В1", "В2", "З1", "З2"]);
  });

  it("радиус отсекает, без точки не попадают, больше предела не берём", () => {
    expect(routeAround([shop(1, "А", 4), shop(2, "Б", 6), shop(3, "В", null)], ME, 5).map(s => s.name)).toEqual(["А"]);
    const many = Array.from({ length: 40 }, (_, i) => shop(i + 1, `М${i}`, 0.05 * (i + 1)));
    const way = routeAround(many, ME, 5);
    expect(way).toHaveLength(ROUTE_LIMIT);
    expect(way[0].name).toBe("М0");
  });

  it("до каждой точки — от предыдущей, а не от меня", () => {
    expect(legsKm([shop(1, "А", 1), shop(2, "Б", 3), shop(3, "В", 2)], ME).map(km => +km.toFixed(1))).toEqual([1, 2, 1]);
  });

  it("ссылка: «широта,долгота», начало — «я здесь»", () => {
    // Было «долгота,широта»: карта строила маршрут в другой стране.
    expect(routeUrl([shop(1, "А", 0), shop(2, "Б", null)])).toBe("https://yandex.ru/maps/?rtext=~41.55,60.63&rtt=auto");
  });
});

describe("экран", () => {
  function show() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    return render(<QueryClientProvider client={client}><ShopsScreen /></QueryClientProvider>);
  }
  const as = (role: string) => useAuthStore.setState({ user: { id: 10, name: "Кто-то", role } as never, isLoading: false } as never);

  beforeEach(() => {
    useLangStore.setState({ lang: "ru" });
    useShopQueue.setState({ shops: [], loaded: true });
    for (const f of Object.values(api)) f.mockReset().mockResolvedValue([]);
    api.getMyShops.mockResolvedValue([shop(1, "Дальний", 7), shop(2, "Ближний", 0.4, { debt: "150000", district: "Хива" })]);
    gps.getForegroundPermissionsAsync.mockReset().mockResolvedValue({ status: "granted" });
    gps.getLastKnownPositionAsync.mockReset().mockResolvedValue(null);
    gps.getCurrentPositionAsync.mockReset().mockResolvedValue({ coords: { ...ME, accuracy: 10 } });
    mockRouter.push.mockClear();
  });
  const order = (a: string, b: string) => screen.getByText(a).compareDocumentPosition(screen.getByText(b)) & Node.DOCUMENT_POSITION_FOLLOWING;

  it("агент: ближний первым, с расстоянием и долгом; корзина ведёт в заказ этого магазина", async () => {
    as("agent"); show();
    expect(await screen.findByText("400 м · ул. 2")).toBeTruthy();
    expect(order("Ближний", "Дальний")).toBeTruthy();
    expect(screen.getByText(/^Долг 150\s?000/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Новый заказ: Ближний"));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/order/new", params: { shopId: "2", shopName: "Ближний" } });
    fireEvent.click(screen.getByText("Дальний"));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/shop/[id]", params: { id: "1" } });
  });

  it("недавнее место — сразу, не дожидаясь спутников", async () => {
    gps.getLastKnownPositionAsync.mockResolvedValue({ coords: { ...ME, accuracy: 60 } });
    gps.getCurrentPositionAsync.mockReturnValue(new Promise(() => {}));
    as("agent"); show();
    expect(await screen.findByText("400 м · ул. 2")).toBeTruthy();
  });

  it("не разрешено — список стоит, причина сказана, «Разрешить» спрашивает", async () => {
    gps.getForegroundPermissionsAsync.mockResolvedValue({ status: "denied", canAskAgain: true });
    gps.requestForegroundPermissionsAsync.mockReset().mockResolvedValue({ status: "granted" });
    as("agent"); show();
    expect(await screen.findByText("Геолокация не разрешена")).toBeTruthy();
    // Отказал — сами не переспрашиваем.
    expect(gps.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(screen.getByText("Дальний")).toBeTruthy();
    expect(screen.queryByText(/\d (км|м) ·/)).toBeNull();
    fireEvent.click(screen.getByText("Разрешить"));
    expect(await screen.findByText("400 м · ул. 2")).toBeTruthy();
    expect(screen.queryByText("Геолокация не разрешена")).toBeNull();
  });

  it("система больше не спрашивает — «Разрешить» открывает настройки телефона", async () => {
    // Раньше «Ещё раз» молча повторяло отказ: нажимать можно было бесконечно.
    const open = jest.fn(async () => {});
    (Linking as unknown as { openSettings: () => Promise<void> }).openSettings = open;
    gps.getForegroundPermissionsAsync.mockResolvedValue({ status: "denied", canAskAgain: false });
    as("agent"); show();
    fireEvent.click(await screen.findByText("Разрешить"));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
  });

  it("место не нашлось — это не запрет: «Ещё раз» ищет снова", async () => {
    // Дважды: сначала по вышкам и Wi-Fi, потом со спутников.
    gps.getCurrentPositionAsync.mockReset().mockRejectedValueOnce(new Error("no fix")).mockRejectedValueOnce(new Error("no fix")).mockResolvedValue({ coords: { ...ME, accuracy: 10 } });
    as("agent"); show();
    expect(await screen.findByText("Не удалось понять, где вы")).toBeTruthy();
    fireEvent.click(screen.getByText("Ещё раз"));
    expect(await screen.findByText("400 м · ул. 2")).toBeTruthy();
  });

  it("район — чипом: в списке только он, «Рядом» возвращает всех", async () => {
    as("agent"); show();
    await screen.findByText("400 м · ул. 2");
    const chip = screen.getAllByRole("radio").find(el => el.textContent === "Хива1")!;
    fireEvent.click(chip);
    await waitFor(() => expect(screen.queryByText("Дальний")).toBeNull());
    expect(await screen.findByText("Ближний")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("radio").find(el => el.textContent === "Рядом")!);
    expect(await screen.findByText("Дальний")).toBeTruthy();
  });

  it("мерчандайзер заказов не оформляет — корзины нет, а карточка открывается", async () => {
    as("merchandiser"); show();
    await screen.findByText("Ближний");
    expect(screen.queryByLabelText(/^Новый заказ/)).toBeNull();
    fireEvent.click(screen.getByText("Ближний"));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/shop/[id]", params: { id: "2" } });
  });

  it("сбой связи — не «магазинов пока нет», а загруженное от сбоя не пропадает", async () => {
    api.getMyShops.mockReset().mockRejectedValueOnce(new Error("Network Error")).mockResolvedValue([shop(1, "Дальний", 7)]);
    as("merchandiser"); show();
    expect(await screen.findByText("Не удалось загрузить магазины")).toBeTruthy();
    expect(screen.queryByText("Магазинов пока нет")).toBeNull();
    fireEvent.click(screen.getByText("Повторить"));
    expect(await screen.findByText("Дальний")).toBeTruthy();
  });
});
