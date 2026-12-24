/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Что происходит с работой агента, когда связь и сессия ведут себя как в поле.
 *
 * Все проверки здесь — поведенческие: они гоняют настоящие стор и перехватчик,
 * а не ищут строки в исходниках. Каждая падает на прежнем коде.
 *
 * Разбираются четыре беды одной смены:
 *   • истёкший за ночь токен помечал накопленные заказы «сервер отказал
 *     навсегда», и после повторного входа они уже не уходили никогда;
 *   • отметка о доставке, поставленная во время прохода синхронизации,
 *     затиралась срезом, снятым до отправки, — заказ снова числился «В пути»;
 *   • переполненное хранилище телефона: заказ не записывался на диск, а экран
 *     рапортовал «сохранён офлайн» и закрывался;
 *   • общий сменный телефон: данные и координаты предыдущего агента
 *     доставались следующему.
 */

const mockRouteParams: Record<string, string> = {};

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
    getAllKeys: jest.fn(async () => []),
    multiRemove: jest.fn(async () => {}),
  },
}));

jest.mock("../storage", () => ({
  SecureStore: {
    getItemAsync: jest.fn(async () => null),
    setItemAsync: jest.fn(async () => {}),
    deleteItemAsync: jest.fn(async () => {}),
  },
}));

jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  createOrder: jest.fn(),
  markOutForDelivery: jest.fn(),
  markDelivered: jest.fn(),
  markFailed: jest.fn(),
  completeDelivery: jest.fn(),
  getProducts: jest.fn(),
  getAvailableShops: jest.fn(),
  getMe: jest.fn(),
  login: jest.fn(),
  logout: jest.fn(),
}));

jest.mock("../backgroundLocation", () => ({
  stopBackgroundTracking: jest.fn(async () => {}),
  settleUnownedPoints: jest.fn(async () => {}),
}));

// ── Окружение экрана заказа ─────────────────────────────────────────────────
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => mockRouteParams,
  useFocusEffect: jest.fn(),
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
}));

jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
// Камера в выборе товара (скан прибавляет единицу) — нативного модуля в jest нет.
jest.mock("expo-camera", () => ({
  CameraView: "CameraView",
  useCameraPermissions: () => [{ granted: true }, jest.fn(async () => ({ granted: true }))],
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock("../store/theme", () => {
  const colors = {
    bg: { primary: "#fff", secondary: "#f7f7f7", card: "#fff", elevated: "#f0f0f0", input: "#e0e0e0" },
    text: { primary: "#000", secondary: "#666", tertiary: "#888", muted: "#999" },
    border: { default: "#ddd", subtle: "#eee" },
    brand: { primary: "#3b6fe0", primaryDim: "#e8edf8", primaryLight: "#5b8cf0" },
    accent: { primary: "#3b6fe0", success: "#34c473", warning: "#d4973a", danger: "#d45050", info: "#3b6fe0" },
    status: {
      success: "#34c473", warning: "#d4973a", danger: "#d45050", info: "#3b6fe0",
      successDim: "#e8f8f0", warningDim: "#fdf0e0", dangerDim: "#fde8e8", infoDim: "#e8edf8",
    },
  };
  return { useThemeColors: () => colors, useThemeStore: (pick = (s: object): unknown => s) => pick({ isDark: false }) };
});

jest.mock("../store/recentShops", () => ({
  getRecentShopIds: jest.fn(async () => []),
  addRecentShop: jest.fn(async () => {}),
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const storage = AsyncStorage as unknown as {
  getItem: jest.Mock; setItem: jest.Mock; removeItem: jest.Mock;
  getAllKeys: jest.Mock; multiRemove: jest.Mock;
};

const { useOfflineStore, isRetryableError } = require("../store/offline");
const { useAuthStore } = require("../store/auth");
const { useCartStore } = require("../store/cart");
const apiMock = require("../api");
const bgLocation = require("../backgroundLocation");

/** Ошибка «сессия недействительна» ровно в том виде, в каком её отдаёт сервер. */
function sessionExpiredError(status = 401) {
  const e = new Error("Требуется вход") as Error & {
    serverRejected?: boolean; trpcMessage?: string; response?: { status: number };
  };
  // 401 приходит конвертом tRPC — с сообщением и пометкой «сервер ответил».
  // Именно поэтому прежний порядок проверок делал ветку статусов недостижимой.
  e.trpcMessage = "Требуется вход";
  e.serverRejected = true;
  e.response = { status };
  return e;
}

beforeEach(() => {
  jest.clearAllMocks();
  storage.getItem.mockImplementation(async () => null);
  storage.setItem.mockImplementation(async () => {});
  storage.removeItem.mockImplementation(async () => {});
  storage.getAllKeys.mockImplementation(async () => []);
  useOfflineStore.setState({ orders: [], deliveryActions: [], loaded: true, syncingOrders: false, syncingActions: false });
  useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
  for (const key of Object.keys(mockRouteParams)) delete mockRouteParams[key];
});

// ── 1. Истёкшая сессия — не отказ по существу ───────────────────────────────
describe("истёкшая сессия не хоронит очередь", () => {
  it("401 с конвертом tRPC считается временным", () => {
    // Прежний порядок: сначала проверялся конверт — и 401 сразу получал
    // «сервер отказал навсегда».
    expect(isRetryableError(sessionExpiredError(401))).toBe(true);
  });

  it("403 (роль сняли, привязку к организации сорвало) — тоже временный", () => {
    expect(isRetryableError(sessionExpiredError(403))).toBe(true);
  });

  it("отказ по существу с тем же конвертом по-прежнему окончателен", () => {
    const e = new Error("Недостаточно товара") as any;
    e.trpcMessage = "Недостаточно товара";
    e.serverRejected = true;
    e.response = { status: 500 };
    expect(isRetryableError(e)).toBe(false);
  });

  it("после 401 заказ снова уходит следующим проходом, а не остаётся красным навсегда", async () => {
    apiMock.createOrder.mockRejectedValue(sessionExpiredError(401));
    // Заказ агента и сам агент: ничьё (без хозяина) очередь не отправляет никому.
    useAuthStore.setState({ user: { id: 1, name: "Агент А" }, isAuthenticated: true });
    useOfflineStore.setState({
      orders: [{
        id: "o1",
        input: { shopId: 1, items: [{ productId: 1, quantity: 2, unitPrice: 1000 }] },
        shopName: "Магазин у дороги",
        createdAt: new Date().toISOString(),
        synced: false,
        ownerId: 1,
      }],
    });

    await useOfflineStore.getState().syncAll();
    const afterFirst = useOfflineStore.getState().orders[0];
    expect(afterFirst.synced).toBe(false);
    expect(afterFirst.retryable).toBe(true);

    // Агент вошёл заново — очередь обязана уйти сама. На прежнем коде
    // shouldAutoSync больше не брал эту запись, и второй проход не делал
    // ни одного запроса.
    apiMock.createOrder.mockResolvedValue({ id: 55, total: 2000 });
    const second = await useOfflineStore.getState().syncAll();
    expect(apiMock.createOrder).toHaveBeenCalledTimes(2);
    expect(second.synced).toBe(1);
    expect(useOfflineStore.getState().orders[0].synced).toBe(true);
  });
});

// ── 2. Отметка о доставке, поставленная во время прохода ────────────────────
describe("проход синхронизации не затирает то, что пришло во время него", () => {
  // Отметки курьера и сам курьер: ничьё очередь не отправляет никому.
  beforeEach(() => { useAuthStore.setState({ user: { id: 1, name: "Агент А" }, isAuthenticated: true }); });
  it("отметка о доставке, поставленная в полёте, остаётся и в стейте, и на диске", async () => {
    let finishFlight: (v: unknown) => void = () => {};
    apiMock.markOutForDelivery.mockImplementation(
      () => new Promise((resolve) => { finishFlight = resolve; }),
    );

    useOfflineStore.setState({
      deliveryActions: [{
        id: "a-in-flight",
        action: { type: "markOutForDelivery", orderId: 101 },
        createdAt: new Date().toISOString(),
        synced: false,
        ownerId: 1,
      }],
    });

    const pass = useOfflineStore.getState().syncDeliveryActions();
    // Дать проходу дойти до отправки.
    await new Promise((r) => setTimeout(r, 0));

    // Курьер на следующей точке отмечает заказ доставленным с наличными.
    await useOfflineStore.getState().addDeliveryAction({
      id: "a-queued-during",
      action: { type: "markDelivered", orderId: 102, cashAmount: "450000.00" },
      createdAt: new Date().toISOString(),
      synced: false,
      // Хозяина экран снимает до запроса: без него очередь запись не берёт.
      ownerId: 1,
    } as any);

    finishFlight({});
    await pass;

    const ids = useOfflineStore.getState().deliveryActions.map((a: any) => a.id);
    expect(ids).toContain("a-queued-during");

    // И то же самое должно лежать на диске: после перезапуска приложения
    // стейт восстанавливается только оттуда.
    const writes = storage.setItem.mock.calls.filter((c: any[]) => c[0] === "pending_delivery_actions");
    const lastWrite = JSON.parse(writes[writes.length - 1][1]);
    expect(lastWrite.map((a: any) => a.id)).toContain("a-queued-during");
  });
});

// ── 2а. Очередь курьера: по одному и в порядке постановки ──────────────────
describe("отметки курьера уходят по одной и по порядку", () => {
  beforeEach(() => { useAuthStore.setState({ user: { id: 1, name: "Агент А" }, isAuthenticated: true }); });
  const at = (sec: number) => new Date(Date.UTC(2026, 8, 12, 10, 0, sec)).toISOString();

  it("порядок — по createdAt, а не по положению в списке; «выехал» раньше «доставлен»", async () => {
    const calls: string[] = [];
    apiMock.markOutForDelivery.mockImplementation(async (id: number) => { calls.push(`out:${id}`); });
    apiMock.markDelivered.mockImplementation(async (id: number) => { calls.push(`done:${id}`); });
    useOfflineStore.setState({
      deliveryActions: [
        { id: "b", action: { type: "markDelivered", orderId: 7, cashAmount: "10" }, createdAt: at(5), synced: false, ownerId: 1 },
        { id: "a", action: { type: "markOutForDelivery", orderId: 7 }, createdAt: at(1), synced: false, ownerId: 1 },
      ],
    });
    const r = await useOfflineStore.getState().syncDeliveryActions();
    expect(calls).toEqual(["out:7", "done:7"]);
    expect(r).toEqual({ synced: 2, failed: 0 });
  });

  it("сеть упала на первом — остальные ждут следующего прохода, а не бьются в неё", async () => {
    apiMock.markOutForDelivery.mockRejectedValue(new Error("Network Error"));
    apiMock.markDelivered.mockResolvedValue(undefined);
    useOfflineStore.setState({
      deliveryActions: [
        { id: "a", action: { type: "markOutForDelivery", orderId: 7 }, createdAt: at(1), synced: false, ownerId: 1 },
        { id: "b", action: { type: "markDelivered", orderId: 8, cashAmount: "10" }, createdAt: at(2), synced: false, ownerId: 1 },
      ],
    });
    const r = await useOfflineStore.getState().syncDeliveryActions();
    expect(apiMock.markDelivered).not.toHaveBeenCalled();
    expect(r).toEqual({ synced: 0, failed: 1 });
    const byId = Object.fromEntries(useOfflineStore.getState().deliveryActions.map((a: any) => [a.id, a]));
    expect(byId.a.status).toBe("failed");
    expect(byId.a.retryable).toBe(true);
    expect(byId.b.status).not.toBe("failed");
    expect(byId.b.synced).toBe(false);
  });

  it("отказ по существу (заказ не ваш) не останавливает остальные", async () => {
    apiMock.markOutForDelivery.mockRejectedValue(new Error("Заказ не найден или не назначен на вас"));
    apiMock.markDelivered.mockResolvedValue(undefined);
    useOfflineStore.setState({
      deliveryActions: [
        { id: "a", action: { type: "markOutForDelivery", orderId: 7 }, createdAt: at(1), synced: false, ownerId: 1 },
        { id: "b", action: { type: "markDelivered", orderId: 8, cashAmount: "10" }, createdAt: at(2), synced: false, ownerId: 1 },
      ],
    });
    const r = await useOfflineStore.getState().syncDeliveryActions();
    expect(apiMock.markDelivered).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ synced: 1, failed: 1 });
  });
});

// ── 3. Переполненное хранилище ──────────────────────────────────────────────
describe("постановка в очередь честно сообщает о неудаче", () => {
  // Кто-то вошёл: без хозяина очередь запись не берёт вовсе (keep-own-work.test),
  // и «false» здесь значил бы не переполненный диск, а отказ по хозяину.
  beforeEach(() => { useAuthStore.setState({ user: { id: 1, name: "Агент А" }, isAuthenticated: true }); });

  it("addOrder возвращает false, если запись на диск не удалась", async () => {
    storage.setItem.mockRejectedValue(new Error("QUOTA_EXCEEDED"));
    const ok = await useOfflineStore.getState().addOrder({
      id: "o-disk-full",
      input: { shopId: 1, items: [{ productId: 1, quantity: 1, unitPrice: 100 }] },
      shopName: "Магазин",
      createdAt: new Date().toISOString(),
      synced: false,
    } as any);
    // Прежде возвращался undefined, и экран считал заказ сохранённым: стирал
    // черновик, закрывался и показывал «Заказ сохранён офлайн».
    expect(ok).toBe(false);
  });

  it("при удачной записи возвращается true", async () => {
    const ok = await useOfflineStore.getState().addOrder({
      id: "o-ok",
      input: { shopId: 1, items: [{ productId: 1, quantity: 1, unitPrice: 100 }] },
      shopName: "Магазин",
      createdAt: new Date().toISOString(),
      synced: false,
    } as any);
    expect(ok).toBe(true);
  });

  it("addDeliveryAction сообщает о неудаче так же", async () => {
    storage.setItem.mockRejectedValue(new Error("QUOTA_EXCEEDED"));
    const ok = await useOfflineStore.getState().addDeliveryAction({
      id: "a-disk-full",
      action: { type: "markDelivered", orderId: 7, cashAmount: "100000.00" },
      createdAt: new Date().toISOString(),
      synced: false,
    } as any);
    expect(ok).toBe(false);
  });
});

// ── 4. Общий сменный телефон ────────────────────────────────────────────────
describe("смена агента на общем телефоне", () => {
  it("выход останавливает фоновый трекинг, а буфер координат оставляет хозяину", async () => {
    useAuthStore.setState({ user: { id: 1, name: "Агент А" }, isAuthenticated: true });

    await useAuthStore.getState().logout();

    // Иначе точки уходившего агента заливались под сессией сменщика: сервер
    // берёт автора из токена, а время съёмки приходит честное.
    expect(bgLocation.stopBackgroundTracking).toHaveBeenCalled();
    const removed = storage.removeItem.mock.calls.map((c: any[]) => c[0]);
    // Буфер не стирается: точки помечены хозяином и ждут его входа.
    expect(removed).not.toContain("pending_locations");
    expect(removed).toContain("gps_auto_track");
  });

  it("вход чистит кэши предыдущей сессии, даже если logout не вызывался", async () => {
    apiMock.login.mockResolvedValue({ user: { id: 2, name: "Агент Б" }, token: "t", success: true });

    await useAuthStore.getState().login("b@example.com", "pass");

    // Сессия предыдущего агента чаще заканчивается ответом 401, а не выходом:
    // тогда каталог и недавние магазины прежнего оставались на диске.
    // Черновики — под номером человека и сменщику не видны (keep-own-work).
    expect(storage.removeItem.mock.calls.map((c: any[]) => c[0])).toContain("cached_products");
  });

  it("очередь отправки при выходе НЕ трогается — это несделанная работа", async () => {
    useAuthStore.setState({ user: { id: 1, name: "Агент А" }, isAuthenticated: true });
    await useAuthStore.getState().logout();
    const removed = storage.removeItem.mock.calls.map((c: any[]) => c[0]);
    expect(removed).not.toContain("pending_orders");
    expect(removed).not.toContain("pending_delivery_actions");
  });
});

// ── 6. Заказ, в котором остаток неизвестен ──────────────────────────────────
describe("заказ с неизвестным остатком можно оформить", () => {
  it("остаток дочитывается из каталога, а не считается нулевым", async () => {
    apiMock.getAvailableShops.mockResolvedValue([{ id: 5, name: "Магазин у дороги", city: "Ташкент" }]);
    apiMock.getProducts.mockResolvedValue([
      { id: 7, name: "Сахар 1 кг", code: "S1", unitPrice: "12000.00", available: "25.000", unit: "кг" },
    ]);

    // Корзина, набранная, когда сервер остатка не прислал.
    mockRouteParams.fromCart = "1";
    useAuthStore.setState({ user: { id: 1, name: "Агент А", role: "agent" }, isAuthenticated: true });
    useCartStore.setState({ carts: { 1: [{ productId: 7, name: "Сахар 1 кг", unitPrice: 12000, quantity: "1", discount: "0", available: null }] } });

    const NewOrderScreen = require("../../app/order/new").default;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      React.createElement(QueryClientProvider, { client },
        React.createElement(NewOrderScreen)),
    );

    // Сначала — выбор магазина.
    const shop = await screen.findByText("Магазин у дороги");
    fireEvent.click(shop);

    // Товар уже в заказе. Прежде здесь стояло «Остаток: 0 (превышено!)»,
    // кнопка не нажималась ни при каком количестве, и агент у полки уходил
    // с уверенностью, что товара нет.
    // Экран ждёт две выдачи подряд — магазины, затем каталог.
    await waitFor(() => {
      expect(screen.getByTestId("line-stock-7").textContent).toMatch(/На складе 25/);
    });
    expect(screen.queryByTestId("order-blocked")).toBeNull();
  // Пятнадцать секунд вместо стандартных пяти: тест поднимает настоящий экран
  // заказа и ждёт две выдачи подряд — магазины, затем каталог. На общем
  // прогоне, где рядом работают два десятка наборов, в пять секунд он
  // укладывался не всегда и падал по бюджету ЦЕЛИКОМ — в выводе это выглядело
  // как «Exceeded timeout of 5000 ms», а не как несошедшаяся проверка.
  }, 15_000);
});

// ── 5. Перехватчик 401 ──────────────────────────────────────────────────────
describe("перехватчик 401 в сетевом слое", () => {
  it("гасит сессию и стирает кэши предыдущего пользователя", async () => {
    jest.resetModules();
    jest.dontMock("../api");

    const handlers: { onError?: (e: unknown) => unknown } = {};
    jest.doMock("axios", () => {
      const instance = {
        interceptors: {
          request: { use: () => {} },
          response: { use: (_ok: unknown, onError: (e: unknown) => unknown) => { handlers.onError = onError; } },
        },
        get: async () => {
          const err = Object.assign(new Error("Request failed with status code 401"), {
            config: { url: "/auth.me" },
            response: { status: 401, data: {} },
          });
          return handlers.onError!(err);
        },
        post: async () => ({ data: {} }),
      };
      const axiosStub = { create: () => instance, isAxiosError: () => true };
      return { __esModule: true, default: axiosStub, ...axiosStub };
    });

    const freshStorage = require("@react-native-async-storage/async-storage").default;
    const { getMe } = require("../api");
    const { useAuthStore: freshAuth } = require("../store/auth");
    freshAuth.setState({ user: { id: 1, name: "Агент А" }, isAuthenticated: true });

    await expect(getMe()).rejects.toBeTruthy();

    expect(freshAuth.getState().isAuthenticated).toBe(false);
    // Раньше здесь стирался только токен, а кэш каталога и магазинов
    // предыдущего агента оставался на диске до следующего logout(), которого
    // могло и не быть. Буфер точек — его работа — не стирается.
    const removed = freshStorage.removeItem.mock.calls.map((c: any[]) => c[0]);
    expect(removed).toContain("cached_products");
    expect(removed).not.toContain("pending_locations");
  });
});
