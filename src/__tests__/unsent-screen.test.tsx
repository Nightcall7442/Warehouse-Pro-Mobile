/**
 * «Не отправлено» и полоса наверху: что ещё на телефоне и что с ним делать.
 *
 * Отказ сервера по отметке курьера или визиту за вчера не видел никто: вкладки
 * «Заказы» у курьера и мерчандайзера нет, а полоса говорила «ожидает отправки».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), navigate: jest.fn() };
const mockPlace = { path: "/" };
const mockNet: { tell?: (s: { isConnected: boolean | null }) => void } = {};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter, usePathname: () => mockPlace.path, useFocusEffect: jest.fn() }));
jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: { addEventListener: (fn: (s: { isConnected: boolean | null }) => void) => { mockNet.tell = fn; return () => {}; } },
}));
jest.mock("react-native-safe-area-context", () => {
  const { createContext, useContext } = require("react");
  const SafeAreaInsetsContext = createContext({ top: 40, bottom: 20, left: 0, right: 0 });
  return { SafeAreaInsetsContext, useSafeAreaInsets: () => useContext(SafeAreaInsetsContext) };
});
jest.mock("../api", () => ({ API_BASE: "https://test.local", createOrder: jest.fn(), markDelivered: jest.fn(), updatePlanStatus: jest.fn(), createShop: jest.fn() }));
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
jest.mock("../lib/track-points", () => ({ flushPendingLocations: jest.fn(async () => {}) }));

import React from "react";
import { Alert, Text } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import UnsentScreen from "../../app/unsent";
import * as api from "../api";
import { OfflineBanner } from "../components/OfflineBanner";
import { unsentNow, unsentWords } from "../lib/unsent";
import { useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";
import { useVisitQueue } from "../store/visit-queue";
import { answer, showScreen, signIn } from "../__mocks__/screen-doubles";

const apiMock = api as unknown as Record<string, jest.Mock>;
const AT = new Date(Date.now() - 26 * 3_600_000).toISOString();
const base = { createdAt: AT, synced: false, ownerId: 1 };
const order = (over: object = {}) => ({ ...base, id: "o1", shopName: "Лавка у моста", status: "pending", input: { shopId: 5, idempotencyKey: "k", items: [{ productId: 7, quantity: 2, unitPrice: 9000 }] }, ...over });
const visit = (over: object = {}) => ({ ...base, id: "v1", planId: 31, status: "visited", shopName: "Продукты 24", status_: "pending", ...over });
const REFUSED = { status: "failed", status_: "failed", retryable: false };
let alert: jest.SpyInstance;

beforeEach(async () => {
  jest.clearAllMocks();
  mockPlace.path = "/";
  await AsyncStorage.clear();
  signIn("agent");
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [], loaded: true, syncingOrders: false, syncingActions: false });
  useVisitQueue.setState({ actions: [], loaded: true, syncing: false });
  useShopQueue.setState({ shops: [], loaded: true, syncing: false });
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => alert.mockRestore());

describe("страница «Не отправлено»", () => {
  it("пусто — так и сказано, кнопок нет", () => {
    showScreen(<UnsentScreen />);
    expect(screen.getByText("Всё отправлено")).toBeTruthy();
    expect(screen.queryByTestId("send-now")).toBeNull();
  });

  it("ждущее видно с причиной; «Отправить сейчас» не ждёт пауз между попытками", async () => {
    useOfflineStore.setState({ orders: [order({ status: "failed", failure: "broken", retryable: true, attempts: 3, triedAt: Date.now() })] as never });
    apiMock.createOrder.mockResolvedValue({ id: 900 });
    showScreen(<UnsentScreen />);
    expect(screen.getByText("Лавка у моста")).toBeTruthy();
    expect(screen.getByText("На сервере ошибка — попробуем ещё раз сами")).toBeTruthy();
    fireEvent.click(screen.getByTestId("send-now"));
    expect(await screen.findByText("Всё отправлено")).toBeTruthy();
    expect(apiMock.createOrder).toHaveBeenCalledTimes(1);
  });

  it("отказ по визиту за вчера виден словами сервера: повторить или убрать, но не молча", async () => {
    useVisitQueue.setState({ actions: [visit({ ...REFUSED, status: "visited", error: "Визит заблокирован: вы были далеко от магазина" })] as never });
    showScreen(<UnsentScreen />);
    expect(screen.getByText("Визит заблокирован: вы были далеко от магазина")).toBeTruthy();
    // Само не уйдёт — и обещать этого нельзя.
    expect(screen.queryByText(/Уйдёт само/)).toBeNull();
    fireEvent.click(screen.getByText("Удалить из очереди"));
    expect(answer(alert, false)).toMatch(/Удалить/);
    expect(useVisitQueue.getState().actions).toHaveLength(1);
    fireEvent.click(screen.getByText("Удалить из очереди"));
    answer(alert, true);
    await waitFor(() => expect(useVisitQueue.getState().actions).toHaveLength(0));
  });

  it("кнопки — у того, что само не уйдёт: ждущее отправляет одна кнопка на всех", () => {
    useOfflineStore.setState({ orders: [
      order({ status: "failed", failure: "offline", retryable: true }),
      order({ id: "o2", shopName: "Барака", ...REFUSED, error: "Магазин закрыт" }),
    ] as never });
    showScreen(<UnsentScreen />);
    expect(screen.getByText("Заказы")).toBeTruthy();
    expect(screen.getAllByText("Повторить")).toHaveLength(1);
    expect(screen.getAllByLabelText("Удалить из очереди")).toHaveLength(1);
    expect(screen.queryByText("Нажмите для повторной отправки")).toBeNull();
  });

  it("чужое на общем телефоне не показано: кнопка рядом с ним ничего бы не сделала", () => {
    useOfflineStore.setState({ orders: [order({ ownerId: 2 })] as never });
    useVisitQueue.setState({ actions: [visit({ ownerId: 2 })] as never });
    showScreen(<UnsentScreen />);
    expect(screen.getByText("Всё отправлено")).toBeTruthy();
  });
});

describe("полоса наверху", () => {
  function Under() { return <Text testID="under">{String(useSafeAreaInsets().top)}</Text>; }
  const show = () => showScreen(<OfflineBanner><Under /></OfflineBanner>);

  it("всё ушло и связь есть — полосы нет, экран сам отступает от часов", () => {
    show();
    expect(screen.queryByTestId("unsent-strip")).toBeNull();
    expect(screen.getByTestId("under").textContent).toBe("40");
  });

  it("считает словами и открывает список; отступ под часами уже отдан — второго нет", () => {
    useOfflineStore.setState({ orders: [order(), order({ id: "o2" })] as never });
    useVisitQueue.setState({ actions: [visit()] as never });
    show();
    expect(screen.getByText("2 заказа и 1 визит ожидают отправки")).toBeTruthy();
    expect(screen.getByTestId("under").textContent).toBe("0");
    fireEvent.click(screen.getByTestId("unsent-strip"));
    expect(mockRouter.navigate).toHaveBeenCalledWith("/unsent");
  });

  it("отказ важнее ожидания: ждущее уйдёт само, а этому нужен человек", () => {
    useOfflineStore.setState({ orders: [order(), order({ id: "o2", ...REFUSED, error: "Магазин закрыт" })] as never });
    show();
    expect(screen.getByText("Сервер не принял: 1 · посмотреть")).toBeTruthy();
    // Отказ не «ждёт отправки»: по этому счёту приложение пробует снова по часам.
    expect(unsentNow()).toMatchObject({ orders: 1, total: 1, refused: 1 });
  });

  it("на самом списке полоса та же, но никуда не зовёт", () => {
    mockPlace.path = "/unsent";
    useOfflineStore.setState({ orders: [order({ ...REFUSED, error: "Магазин закрыт" })] as never });
    show();
    expect(screen.getByText("Сервер не принял: 1")).toBeTruthy();
    expect(screen.queryByTestId("unsent-strip")).toBeNull();
    // Место под полосой прежнее: иначе экран прыгнул бы вверх посреди перехода.
    expect(screen.getByTestId("under").textContent).toBe("0");
  });

  it("связи нет, а отправлять нечего — просто сказано; открывать нечего", () => {
    jest.useFakeTimers();
    try {
      show();
      const wait = (ms: number, isConnected?: boolean) => act(() => { if (isConnected !== undefined) mockNet.tell?.({ isConnected }); jest.advanceTimersByTime(ms); });
      const said = () => screen.queryByText("Нет подключения к интернету");
      // Пропала на миг, в лифте, — экран из-за этого не дёргается.
      wait(1000, false);
      expect(said()).toBeNull();
      wait(9000, true);
      expect(said()).toBeNull();
      // Сеть успела сообщить об этом дважды — ждать заново незачем.
      wait(1500, false);
      wait(1500, false);
      expect(said()).toBeTruthy();
      expect(screen.queryByTestId("unsent-strip")).toBeNull();
      // Вернулась — полосы нет сразу.
      wait(0, true);
      expect(said()).toBeNull();
    } finally { jest.useRealTimers(); }
  });

  it("уходящее прямо сейчас с экрана «неотправленным» не названо", () => {
    useOfflineStore.setState({ orders: [order({ status: "sending" })] as never });
    show();
    expect(screen.queryByTestId("unsent-strip")).toBeNull();
  });

  it("слова склоняются", () => {
    const n = (orders: number, actions: number, visits: number, shops: number, sales = 0, payments = 0) => unsentWords({ orders, actions, visits, shops, sales, payments, total: 0, refused: 0 });
    expect(n(1, 0, 0, 0)).toBe("1 заказ");
    expect(n(5, 2, 0, 0)).toBe("5 заказов и 2 отметки доставки");
    expect(n(21, 11, 3, 1)).toBe("21 заказ, 11 отметок доставки, 3 визита и 1 магазин");
    expect(n(0, 0, 0, 0, 2)).toBe("2 продажи с машины");
    expect(n(0, 0, 0, 0, 0, 5)).toBe("5 оплат");
  });
});
