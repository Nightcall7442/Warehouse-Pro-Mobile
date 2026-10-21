/**
 * Курьер: GPS, «не доставлено / перенести», маршрут дня, подтверждение
 * вручения и курьер на карте супервайзера — на настоящих экранах.
 *
 * ── Что проверяется ─────────────────────────────────────────────────────────
 *
 *   · GPS. Плитка на главной курьера ведёт на вкладку GPS (из панели она
 *     скрыта — без плитки курьер не мог ни включить, ни выключить слежение).
 *     Первый выезд за день ведёт туда же, к окну согласия; второй — нет;
 *     включённое слежение — тоже нет. Окно говорит курьеру правду: след
 *     видят руководитель, супервайзер и диспетчер, магазин — только время.
 *   · Окно причины. Перенос на завтра зовёт courier.reschedule, а не
 *     markFailed; «Просили другой день» сам ставит «Завтра», без дня —
 *     подсказка, что заказ уйдёт в офис; «Другое» без пояснения не
 *     отправляется; ключ, ушедший в запрос, — тот же, что у записи очереди,
 *     когда связь оборвалась. «Перенести» есть и до выезда.
 *   · Точка отметки. Свежая последняя точка телефона уходит с «Доставлено»,
 *     «Не доставлено», «Перенести» и полным оформлением — и в запросе, и в
 *     записи очереди; старше пяти минут — без точки.
 *   · Магазину — ссылка «где мой заказ»; «ждёт офиса» помечен.
 *   · Маршрут. Порядок — по месту, которое задал диспетчер; перенесённые на
 *     другой день — в свёрнутом «Перенесено».
 *   · Подтверждение вручения. После «Доставлено» — окно; «Пропустить»
 *     ничего не кладёт; «Сохранить» ставит в очередь и отправляет;
 *     неотправленные и отвергнутые видны в списке.
 *   · Карта супервайзера. Курьер — квадратной меткой со словом «курьер».
 *
 * Сервер подменён на уровне ../api; очереди, стор входа и экраны настоящие.
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), setParams: jest.fn() };
const mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Redirect: () => null,
  useRouter: () => mockRouter,
  router: mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: jest.fn(),
}));
jest.mock("../api", () => {
  const fns: Record<string, jest.Mock> = {};
  return new Proxy(fns, {
    get(target, name: string) {
      if (name === "__esModule") return true;
      if (!target[name]) target[name] = jest.fn(async () => []);
      return target[name];
    },
  });
});
const mockMapProps: { markers: { id: number; label: string; color: string; shape?: string }[] }[] = [];
jest.mock("../components/YandexMapView", () => ({
  __esModule: true,
  default: (props: (typeof mockMapProps)[number]) => { mockMapProps.push(props); return null; },
  centerOnAgent: jest.fn(),
  fitAllMarkers: jest.fn(),
}));
jest.mock("expo-network", () => ({ getNetworkStateAsync: jest.fn(async () => ({ isConnected: true })) }));
jest.mock("expo-location", () => ({
  Accuracy: { Balanced: 3, High: 4 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getBackgroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  requestBackgroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 41.3, longitude: 69.24, accuracy: 10 }, timestamp: Date.now() })),
  // Последняя точка — для отметок доставки (lib/mark-place); по умолчанию её нет.
  getLastKnownPositionAsync: jest.fn(async () => null),
  startLocationUpdatesAsync: jest.fn(async () => {}),
  stopLocationUpdatesAsync: jest.fn(async () => {}),
  hasStartedLocationUpdatesAsync: jest.fn(async () => false),
}));
jest.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///docs/",
  copyAsync: jest.fn(async () => {}),
  deleteAsync: jest.fn(async () => {}),
}));
jest.mock("react-native-reanimated", () => {
  const { View } = require("react-native");
  return {
    __esModule: true, default: { View }, FadeIn: { duration: () => ({}) },
    useSharedValue: (value: unknown) => ({ value }), useAnimatedStyle: () => ({}),
    withRepeat: (x: unknown) => x, withTiming: (x: unknown) => x, cancelAnimation: () => {},
  };
});
// Подменённый выше reanimated с useSharedValue детектор жестов принял бы за
// настоящий и полез бы в его нативные хуки. Росчерк пальцем здесь не
// проверяется (подпись — на нормализации точек), поэтому жесты — пустышки:
// корень и детектор просто рисуют детей.
jest.mock("react-native-gesture-handler", () => {
  const { View } = require("react-native");
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return {
    GestureHandlerRootView: View,
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    Gesture: { Pan: () => chain },
  };
});
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(), selectionAsync: jest.fn(), notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
}));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("react-native-webview", () => ({ WebView: "WebView" }));
jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true })),
}));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { version: "test" } } }));
jest.mock("../lib/prepare-photo", () => ({ preparePhoto: jest.fn(async (uri: string) => ({ dataUrl: `data:${uri}` })) }));

import React from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Alert, Share } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuthStore } from "../store/auth";
import { useLangStore } from "../i18n";
import { useOfflineStore } from "../store/offline";
import { useProofQueue, type ProofEntry } from "../store/proof-queue";
import { useToastStore } from "../store/toast";
import { addDays, businessToday } from "../lib/business-day";
import { DELIVERY_FAIL_REASONS } from "../lib/delivery-fail-reason";
import { LocationDisclosure } from "../components/LocationDisclosure";

const api = require("../api") as Record<string, jest.Mock>;
const location = require("expo-location") as Record<string, jest.Mock>;
/** Последняя точка телефона, снятая ago мс назад. */
const lastFix = (ago: number) => location.getLastKnownPositionAsync.mockResolvedValue({
  coords: { latitude: 41.311081, longitude: 69.279737, accuracy: 12 }, timestamp: Date.now() - ago,
});
const PLACE = { lat: "41.31108100", lng: "69.27973700" };

const asRole = (role: string) =>
  useAuthStore.setState({ user: { id: 10, name: "Тест Тестов", role } as never, isLoading: false } as never);

function show(node: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

const delivery = (id: number, deliveryStatus: string, extra: Record<string, unknown> = {}) => ({
  id, orderNumber: `ЗК-${id}`, status: "processing", deliveryStatus, total: "33000", shopName: `Магазин ${id}`,
  shopAddress: null, shopCity: null, shopGpsLat: null, shopGpsLng: null,
  createdAt: new Date().toISOString(), deliveredAt: null, routeSeq: null, plannedDeliveryDate: null, ...extra,
});
const TOMORROW = () => addDays(businessToday(), 1)!;
const gpsPushes = () => mockRouter.push.mock.calls.filter(([to]) => (typeof to === "string" ? to : to?.pathname) === "/(tabs)/gps");
/** «Доставлено?» — подтверждаем вторую кнопку окна, как человек. */
const confirmAlerts = () => jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => { buttons?.[1]?.onPress?.(); });

// Первый require экранов на полном наборе — секунды: греем до тестов (как в home-announcements).
beforeAll(() => {
  require("../../app/(tabs)/index");
  require("../../app/(tabs)/deliveries");
  require("../../app/(tabs)/gps");
  require("../../app/(tabs)/tracking");
}, 60_000);

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  for (const k of Object.keys(mockParams)) delete mockParams[k];
  mockMapProps.length = 0;
  useLangStore.setState({ lang: "ru" });
  asRole("courier");
  useOfflineStore.setState({ orders: [], deliveryActions: [], loaded: true, syncingOrders: false, syncingActions: false });
  useProofQueue.setState({ entries: [], loaded: true, syncing: false });
  useToastStore.setState({ toast: null } as never);
  api.getCourierKpi.mockResolvedValue(null);
  api.listMyDeliveries.mockResolvedValue([]);
  api.markOutForDelivery.mockResolvedValue(undefined);
  api.markDelivered.mockResolvedValue(undefined);
  api.markFailed.mockResolvedValue(undefined);
  api.rescheduleDelivery.mockResolvedValue(undefined);
  api.saveDeliveryProof.mockResolvedValue({ success: true, photoCount: 0, hasSignature: false, recipientName: null });
});

// ── GPS ─────────────────────────────────────────────────────────────────────
describe("GPS у курьера", () => {
  it("плитка «GPS» на главной курьера ведёт на вкладку GPS", async () => {
    const Home = require("../../app/(tabs)/index").default;
    show(<Home />);
    fireEvent.click(await screen.findByLabelText("Геолокация"));
    expect(mockRouter.push).toHaveBeenCalledWith("/(tabs)/gps");
  });

  it("окно согласия курьеру: след видят руководитель, супервайзер и диспетчер; магазин — только время", () => {
    const { unmount } = render(<LocationDisclosure visible onAccept={jest.fn()} onDecline={jest.fn()} />);
    expect(screen.getByText("Ваше местоположение увидят руководитель и диспетчер")).toBeTruthy();
    expect(screen.getByText(/руководитель, супервайзер и диспетчер \(оператор\)/)).toBeTruthy();
    expect(screen.getByText(/видит только примерное время приезда — ни карты, ни вашего пути/)).toBeTruthy();
    unmount();

    // Агенту — как было: диспетчер его след не смотрит.
    asRole("agent");
    render(<LocationDisclosure visible onAccept={jest.fn()} onDecline={jest.fn()} />);
    expect(screen.getByText("Ваше местоположение увидит руководитель")).toBeTruthy();
    expect(screen.queryByText(/диспетчер/)).toBeNull();
  });

  it("первый выезд за день ведёт к окну согласия на вкладке GPS; второй — нет", async () => {
    api.listMyDeliveries.mockResolvedValue([delivery(1, "assigned"), delivery(2, "assigned")]);
    const Deliveries = require("../../app/(tabs)/deliveries").default;
    show(<Deliveries />);
    const [first] = await screen.findAllByText("Взять в доставку");
    await act(async () => { fireEvent.click(first); });
    await waitFor(() => expect(gpsPushes()).toEqual([[{ pathname: "/(tabs)/gps", params: { ask: "1" } }]]));

    await act(async () => { fireEvent.click(screen.getAllByText("Взять в доставку")[1]); });
    await waitFor(() => expect(api.markOutForDelivery).toHaveBeenCalledTimes(2));
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
    expect(gpsPushes()).toHaveLength(1);
  });

  it("слежение уже включено — выезд никуда не уводит", async () => {
    await AsyncStorage.setItem("gps_auto_track", "true");
    api.listMyDeliveries.mockResolvedValue([delivery(1, "assigned")]);
    const Deliveries = require("../../app/(tabs)/deliveries").default;
    show(<Deliveries />);
    await act(async () => { fireEvent.click(await screen.findByText("Взять в доставку")); });
    await waitFor(() => expect(api.markOutForDelivery).toHaveBeenCalled());
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
    expect(gpsPushes()).toEqual([]);
  });

  it("вкладка GPS с ask=1 сама открывает окно согласия; «Не сейчас» снимает вопрос и ничего не включает", async () => {
    mockParams.ask = "1";
    const Gps = require("../../app/(tabs)/gps").default;
    show(<Gps />);
    expect(await screen.findByText("Ваше местоположение увидят руководитель и диспетчер")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByText("Не сейчас")); });
    expect(mockRouter.setParams).toHaveBeenCalledWith({ ask: undefined });
    expect(await AsyncStorage.getItem("gps_auto_track")).not.toBe("true");
  });

  it("слежение уже идёт — ask=1 окна не открывает", async () => {
    await AsyncStorage.setItem("gps_auto_track", "true");
    mockParams.ask = "1";
    const Gps = require("../../app/(tabs)/gps").default;
    show(<Gps />);
    await act(async () => { await new Promise(r => setTimeout(r, 30)); });
    expect(screen.queryByText("Ваше местоположение увидят руководитель и диспетчер")).toBeNull();
  });
});

// ── Окно причины ────────────────────────────────────────────────────────────
describe("«Почему не доставлено?»", () => {
  async function openSheet() {
    api.listMyDeliveries.mockResolvedValue([delivery(41, "out_for_delivery")]);
    const Deliveries = require("../../app/(tabs)/deliveries").default;
    show(<Deliveries />);
    fireEvent.click(await screen.findByText("Не доставлено"));
    await screen.findByTestId("fail-sheet");
  }
  const confirmButton = () => screen.getByTestId("fail-confirm");

  it("все причины контракта — кнопками; «Другой день» открывает неделю вперёд", async () => {
    await openSheet();
    for (const code of DELIVERY_FAIL_REASONS) expect(screen.getByTestId(`fail-${code}`)).toBeTruthy();
    expect(screen.getByText("Завтра")).toBeTruthy();
    expect(screen.getByText("Послезавтра")).toBeTruthy();
    fireEvent.click(screen.getByTestId("fail-day-more"));
    for (let i = 1; i <= 7; i++) expect(screen.getByTestId(`fail-day-${addDays(businessToday(), i)}`)).toBeTruthy();
  });

  it("перенос на завтра — courier.reschedule с причиной и ключом, а не «не доставлено»", async () => {
    await openSheet();
    fireEvent.click(screen.getByTestId("fail-asked_reschedule"));
    // «Просили другой день» сам ставит «Завтра»: без дня ушло бы срывом.
    expect(screen.getByTestId("fail-hint").textContent).toContain("вернётся в список: Завтра");
    expect(confirmButton().textContent).toContain("Перенести");
    await act(async () => { fireEvent.click(confirmButton()); });

    await waitFor(() => expect(api.rescheduleDelivery).toHaveBeenCalledTimes(1));
    const [orderId, date, detail] = api.rescheduleDelivery.mock.calls[0];
    expect([orderId, date]).toEqual([41, TOMORROW()]);
    expect(detail).toMatchObject({ reasonCode: "asked_reschedule" });
    expect(detail.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(api.markFailed).not.toHaveBeenCalled();
    await waitFor(() => expect(useToastStore.getState().toast?.message).toBe("Перенесено: Завтра"));
  });

  it("«Просили другой день» без дня — подсказка: заказ уйдёт в офис", async () => {
    await openSheet();
    fireEvent.click(screen.getByTestId("fail-asked_reschedule"));
    fireEvent.click(screen.getByTestId(`fail-day-${TOMORROW()}`));
    expect(screen.getByTestId("fail-hint").textContent).toContain("Без дня заказ уйдёт в офис");
    expect(confirmButton().textContent).toContain("Не доставлено");
  });

  it("до выезда — «Перенести» с карточки: сразу «Завтра», срыва отсюда нет", async () => {
    api.listMyDeliveries.mockResolvedValue([delivery(42, "assigned")]);
    const Deliveries = require("../../app/(tabs)/deliveries").default;
    show(<Deliveries />);
    fireEvent.click(await screen.findByTestId("reschedule-42"));
    expect(screen.getByTestId("fail-sheet").textContent).toContain("Перенести на другой день");
    expect(screen.getByTestId("fail-hint").textContent).toContain("вернётся в список: Завтра");
    // Повторное нажатие день не снимает: без дня отметки до выезда нет.
    fireEvent.click(screen.getByTestId(`fail-day-${TOMORROW()}`));
    expect(screen.getByTestId("fail-hint").textContent).toContain("вернётся в список: Завтра");
    expect(confirmButton().textContent).toContain("Перенести");
    await act(async () => { fireEvent.click(confirmButton()); });
    await waitFor(() => expect(api.rescheduleDelivery).toHaveBeenCalledTimes(1));
    expect(api.rescheduleDelivery.mock.calls[0].slice(0, 2)).toEqual([42, TOMORROW()]);
    expect(api.rescheduleDelivery.mock.calls[0][2]).toMatchObject({ reasonCode: "asked_reschedule" });
    expect(api.markFailed).not.toHaveBeenCalled();
  });

  it("«Другое» без пояснения не отправляется; с пояснением — код, пояснение и ключ", async () => {
    await openSheet();
    fireEvent.click(screen.getByTestId("fail-other"));
    expect(confirmButton().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(confirmButton());
    expect(api.markFailed).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("fail-note"), { target: { value: "Ремонт дороги" } });
    await act(async () => { fireEvent.click(confirmButton()); });
    await waitFor(() => expect(api.markFailed).toHaveBeenCalledTimes(1));
    expect(api.markFailed.mock.calls[0][0]).toBe(41);
    expect(api.markFailed.mock.calls[0][1]).toBeUndefined();
    expect(api.markFailed.mock.calls[0][2]).toMatchObject({ reasonCode: "other", note: "Ремонт дороги" });
    expect(api.rescheduleDelivery).not.toHaveBeenCalled();
  });

  it("связь оборвалась в запросе — запись очереди с тем же ключом, что ушёл в запрос", async () => {
    api.markFailed.mockRejectedValue(new Error("Network Error"));
    await openSheet();
    fireEvent.click(screen.getByTestId("fail-shop_closed"));
    await act(async () => { fireEvent.click(confirmButton()); });

    await waitFor(() => expect(useOfflineStore.getState().deliveryActions).toHaveLength(1));
    const [queued] = useOfflineStore.getState().deliveryActions;
    expect(queued.id).toBe(api.markFailed.mock.calls[0][2].idempotencyKey);
    expect(queued.action).toEqual({ type: "markFailed", orderId: 41, reasonCode: "shop_closed", note: undefined });
    expect(queued.ownerId).toBe(10);
  });
});

// ── Точка отметки ───────────────────────────────────────────────────────────
describe("точка отметки", () => {
  async function route(status = "out_for_delivery") {
    confirmAlerts();
    api.listMyDeliveries.mockResolvedValue([delivery(41, status)]);
    const Deliveries = require("../../app/(tabs)/deliveries").default;
    show(<Deliveries />);
  }

  it("свежая точка — с «Доставлено» и «Не доставлено»: в запросе и в записи очереди", async () => {
    lastFix(60_000);
    await route();
    await act(async () => { fireEvent.click(await screen.findByText("Доставлено")); });
    await waitFor(() => expect(api.markDelivered).toHaveBeenCalledTimes(1));
    expect(api.markDelivered.mock.calls[0]).toEqual([41, undefined, undefined, PLACE]);
    // Разрешение только читается: окно «разрешить доступ» поверх отметки — нет.
    expect(location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("handover-skip"));

    api.markFailed.mockRejectedValue(new Error("Network Error"));
    fireEvent.click(screen.getByText("Не доставлено"));
    await screen.findByTestId("fail-sheet");
    fireEvent.click(screen.getByTestId("fail-shop_closed"));
    await act(async () => { fireEvent.click(screen.getByTestId("fail-confirm")); });
    await waitFor(() => expect(useOfflineStore.getState().deliveryActions).toHaveLength(1));
    expect(api.markFailed.mock.calls[0][2]).toMatchObject(PLACE);
    // В очереди — точка момента нажатия, а не момента отправки.
    expect(useOfflineStore.getState().deliveryActions[0].action).toMatchObject({ type: "markFailed", ...PLACE });
  });

  it("точка старше пяти минут — отметка без неё; без разрешения — тоже", async () => {
    lastFix(6 * 60_000);
    await route();
    await act(async () => { fireEvent.click(await screen.findByText("Доставлено")); });
    await waitFor(() => expect(api.markDelivered).toHaveBeenCalledTimes(1));
    expect(api.markDelivered.mock.calls[0][3]).toEqual({});

    location.getForegroundPermissionsAsync.mockResolvedValueOnce({ status: "denied" });
    lastFix(1_000);
    fireEvent.click(screen.getByTestId("handover-skip"));
    fireEvent.click(screen.getByText("Не доставлено"));
    fireEvent.click(await screen.findByTestId("fail-shop_closed"));
    await act(async () => { fireEvent.click(screen.getByTestId("fail-confirm")); });
    await waitFor(() => expect(api.markFailed).toHaveBeenCalledTimes(1));
    expect(api.markFailed.mock.calls[0][2]).not.toHaveProperty("lat");
  });

  it("полное оформление — с точкой", async () => {
    lastFix(30_000);
    confirmAlerts();
    mockParams.id = "41";
    api.getOrderById.mockResolvedValue({ id: 41, orderNumber: "ЗК-41", status: "processing", total: "33000", subtotal: "33000", createdAt: new Date().toISOString(), shopName: "Магазин",
      items: [{ id: 1, productId: 1, productName: "Сахар 1 кг", quantity: "3", unitPrice: "11000", subtotal: "33000" }], shop: { id: 1, name: "Магазин" } });
    api.completeDelivery.mockResolvedValue({ result: "paid", finalStatus: "delivered" });
    const DeliveryScreen = require("../../app/order/deliver").default;
    show(<DeliveryScreen />);
    await act(async () => { fireEvent.click(await screen.findByText("ЗАВЕРШИТЬ ДОСТАВКУ")); });
    await waitFor(() => expect(api.completeDelivery).toHaveBeenCalledTimes(1));
    expect(api.completeDelivery.mock.calls[0][0]).toMatchObject({ orderId: 41, result: "paid", ...PLACE });
  });
});

// ── Магазину и «ждёт офиса» ─────────────────────────────────────────────────
describe("карточка маршрута", () => {
  it("«Магазину» — ссылка «где мой заказ» в «Поделиться»; не получили — так и говорим", async () => {
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" } as never);
    api.getTrackingLink.mockResolvedValue({ url: "https://app.example.test/t/44.sig", number: "ЗК-44" });
    api.listMyDeliveries.mockResolvedValue([delivery(44, "assigned"), delivery(45, "out_for_delivery")]);
    const Deliveries = require("../../app/(tabs)/deliveries").default;
    show(<Deliveries />);
    await act(async () => { fireEvent.click(await screen.findByTestId("share-tracking-44")); });
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(api.getTrackingLink).toHaveBeenCalledWith(44);
    expect(share.mock.calls[0][0].message).toContain("https://app.example.test/t/44.sig");
    expect(share.mock.calls[0][0].message).toContain("Заказ ЗК-44");

    api.getTrackingLink.mockRejectedValue(new Error("Network Error"));
    await act(async () => { fireEvent.click(screen.getByTestId("share-tracking-45")); });
    await waitFor(() => expect(useToastStore.getState().toast?.message).toBe("Ссылку получить не удалось — проверьте связь"));
    expect(share).toHaveBeenCalledTimes(1);
    share.mockRestore();
  });

  it("заказ ждёт офиса — помечен; обычный — нет", async () => {
    api.listMyDeliveries.mockResolvedValue([delivery(46, "assigned", { status: "pending" }), delivery(47, "assigned")]);
    const Deliveries = require("../../app/(tabs)/deliveries").default;
    show(<Deliveries />);
    expect((await screen.findByTestId("held-46")).textContent).toContain("Ждёт офиса");
    expect(screen.queryByTestId("held-47")).toBeNull();
  });
});

// ── Маршрут дня ─────────────────────────────────────────────────────────────
describe("маршрут дня", () => {
  it("порядок — по месту в маршруте, с кружком номера; без места — в конце", async () => {
    api.listMyDeliveries.mockResolvedValue([
      delivery(1, "assigned", { routeSeq: 2 }),
      delivery(3, "assigned"),
      delivery(2, "assigned", { routeSeq: 1 }),
    ]);
    const Deliveries = require("../../app/(tabs)/deliveries").default;
    show(<Deliveries />);
    await screen.findByText("ЗК-1");
    const order = screen.getAllByText(/^ЗК-\d+$/).map(el => el.textContent);
    expect(order).toEqual(["ЗК-2", "ЗК-1", "ЗК-3"]);
    expect(screen.getByTestId("route-seq-2").textContent).toBe("1");
    expect(screen.getByTestId("route-seq-1").textContent).toBe("2");
    expect(screen.queryByTestId("route-seq-3")).toBeNull();
  });

  it("перенесённые на другой день — свёрнутым «Перенесено», раскрываются, с днём и без кнопок", async () => {
    api.listMyDeliveries.mockResolvedValue([
      delivery(5, "assigned", { plannedDeliveryDate: TOMORROW() }),
      delivery(6, "assigned"),
    ]);
    const Deliveries = require("../../app/(tabs)/deliveries").default;
    show(<Deliveries />);
    await screen.findByText("ЗК-6");
    expect(screen.queryByText("ЗК-5")).toBeNull();
    expect(screen.getByText("ПЕРЕНЕСЕНО (1)")).toBeTruthy();
    // Список и запрос — с перенесёнными: иначе они пропадали бы с телефона до своего дня.
    expect(api.listMyDeliveries).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByTestId("later-toggle"));
    expect(await screen.findByText("ЗК-5")).toBeTruthy();
    expect(screen.getByText("День доставки: Завтра")).toBeTruthy();
    expect(screen.getAllByText("Взять в доставку")).toHaveLength(1);
  });
});

// ── Подтверждение вручения ──────────────────────────────────────────────────
describe("подтверждение вручения", () => {
  async function deliver() {
    confirmAlerts();
    api.listMyDeliveries.mockResolvedValue([delivery(41, "out_for_delivery")]);
    const Deliveries = require("../../app/(tabs)/deliveries").default;
    show(<Deliveries />);
    await act(async () => { fireEvent.click(await screen.findByText("Доставлено")); });
    await waitFor(() => expect(api.markDelivered).toHaveBeenCalled());
    return screen.findByTestId("handover-sheet");
  }

  it("после «Доставлено» — окно; «Пропустить» закрывает его и ничего не кладёт", async () => {
    await deliver();
    fireEvent.click(screen.getByTestId("handover-skip"));
    await waitFor(() => expect(screen.queryByTestId("handover-sheet")).toBeNull());
    expect(useProofQueue.getState().entries).toEqual([]);
    expect(api.saveDeliveryProof).not.toHaveBeenCalled();
  });

  it("пустое не сохраняется; имя принявшего — в очередь под курьером и на сервер", async () => {
    await deliver();
    expect(screen.getByTestId("handover-save").getAttribute("aria-disabled")).toBe("true");
    fireEvent.change(screen.getByTestId("handover-name"), { target: { value: "Дилшод" } });
    await act(async () => { fireEvent.click(screen.getByTestId("handover-save")); });

    await waitFor(() => expect(api.saveDeliveryProof).toHaveBeenCalledWith({ orderId: 41, signature: undefined, recipientName: "Дилшод" }));
    expect(screen.queryByTestId("handover-sheet")).toBeNull();
  });

  it("неотправленные видны: ждущее «Доставлено» — серым, отвергнутое — с причиной, «Повторить» и «Убрать»; чужие — нет", async () => {
    const base = { photos: [], signature: { w: 1000, h: 500, strokes: [[1, 1, 5, 5]] }, createdAt: new Date().toISOString(), synced: false };
    const entries: ProofEntry[] = [
      { ...base, id: "p1", orderId: 41, orderNumber: "ЗК-41", shopName: "Магазин у дома", ownerId: 10, status: "failed", retryable: false, error: "Заказ не ваш" },
      { ...base, id: "p2", orderId: 42, orderNumber: "ЗК-42", ownerId: 10, status: "waiting" },
      { ...base, id: "p3", orderId: 43, orderNumber: "ЗК-43", ownerId: 77, status: "failed", retryable: false, error: "Чужое" },
    ];
    useProofQueue.setState({ entries });
    const Deliveries = require("../../app/(tabs)/deliveries").default;
    show(<Deliveries />);

    expect(await screen.findByText("ПОДТВЕРЖДЕНИЯ ВРУЧЕНИЯ")).toBeTruthy();
    expect(screen.getByText("Сервер отклонил: Заказ не ваш")).toBeTruthy();
    expect(screen.getByText("Ждёт, пока уйдёт отметка «Доставлено».")).toBeTruthy();
    expect(screen.queryByText("ЗК-43")).toBeNull();
    expect(screen.getByText("Убрать")).toBeTruthy();

    await act(async () => { fireEvent.click(screen.getByText("Повторить")); });
    await waitFor(() => expect(api.saveDeliveryProof).toHaveBeenCalledWith(expect.objectContaining({ orderId: 41 })));
    // Второе ждёт своей отметки, чужое не уходит.
    expect(api.saveDeliveryProof).toHaveBeenCalledTimes(2);
    expect(api.saveDeliveryProof.mock.calls.map(c => c[0].orderId).sort()).toEqual([41, 42]);
  });
});

describe("окно вручения и экран сдачи доставки", () => {
  it("снимок с камеры — миниатюрой, «Сохранить» отдаёт его; камеру не дали — говорит, где включить", async () => {
    const picker = require("expo-image-picker") as Record<string, jest.Mock>;
    const { HandoverSheet } = require("../components/delivery/HandoverSheet");
    const onSave = jest.fn();
    picker.launchCameraAsync.mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file:///cache/cam-1.jpg" }] });
    render(<HandoverSheet order={{ id: 41, orderNumber: "ЗК-41", shopName: "Магазин у дома" }} onSkip={jest.fn()} onSave={onSave} />);
    await act(async () => { fireEvent.click(screen.getByTestId("handover-photo")); });
    expect(await screen.findByLabelText("Убрать фото")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByTestId("handover-save")); });
    expect(onSave).toHaveBeenCalledWith({ photoUris: ["file:///cache/cam-1.jpg"] });

    picker.requestCameraPermissionsAsync.mockResolvedValueOnce({ status: "denied" });
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await act(async () => { fireEvent.click(screen.getByTestId("handover-photo")); });
    expect(alert).toHaveBeenCalledWith("Нет доступа", "Разрешите доступ к камере в настройках");
    expect(picker.launchCameraAsync).toHaveBeenCalledTimes(1);
  });

  const ORDER = { id: 41, orderNumber: "ЗК-41", status: "processing", total: "33000", subtotal: "33000", createdAt: new Date().toISOString(), shopName: "Магазин у дома",
    items: [{ id: 1, productId: 1, productName: "Сахар 1 кг", quantity: "3", unitPrice: "11000", subtotal: "33000" }], shop: { id: 1, name: "Магазин у дома" } };

  it("после «Завершить доставку» — окно вручения; «Пропустить» — назад, как раньше", async () => {
    confirmAlerts();
    mockParams.id = "41";
    api.getOrderById.mockResolvedValue(ORDER);
    api.completeDelivery.mockResolvedValue({ result: "paid", finalStatus: "delivered" });
    const DeliveryScreen = require("../../app/order/deliver").default;
    show(<DeliveryScreen />);
    await act(async () => { fireEvent.click(await screen.findByText("ЗАВЕРШИТЬ ДОСТАВКУ")); });
    expect(await screen.findByTestId("handover-sheet")).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("handover-skip"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(useProofQueue.getState().entries).toEqual([]);
  });

  it("полный возврат — вручать нечего: окна нет, экран сразу назад", async () => {
    confirmAlerts();
    mockParams.id = "41";
    api.getOrderById.mockResolvedValue(ORDER);
    api.completeDelivery.mockResolvedValue({ result: "returned", finalStatus: "returned" });
    const DeliveryScreen = require("../../app/order/deliver").default;
    show(<DeliveryScreen />);
    fireEvent.click(await screen.findByText("Возврат"));
    await act(async () => { fireEvent.click(screen.getByText("ЗАВЕРШИТЬ ДОСТАВКУ")); });
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("handover-sheet")).toBeNull();
  });
});

// ── Карта супервайзера ──────────────────────────────────────────────────────
describe("курьер на карте супервайзера", () => {
  it("курьер — квадратной меткой со словом «курьер», агент — круглой, цвета разные", async () => {
    asRole("supervisor");
    const now = new Date().toISOString();
    api.getAgentLocations.mockResolvedValue([
      { id: 1, agentId: 1, agentName: "Вали Агентов", role: "agent", lat: "41.31", lng: "69.24", createdAt: now },
      { id: 2, agentId: 2, agentName: "Акмал Курьеров", role: "courier", lat: "41.32", lng: "69.25", createdAt: now },
    ]);
    const Tracking = require("../../app/(tabs)/tracking").default;
    show(<Tracking />);
    await waitFor(() => expect(mockMapProps.at(-1)?.markers).toHaveLength(2));
    const [agent, courier] = mockMapProps.at(-1)!.markers;
    expect(agent).toMatchObject({ label: "Вали Агентов", shape: "circle" });
    expect(courier).toMatchObject({ label: "Акмал Курьеров · курьер", shape: "square" });
    expect(courier.color).not.toBe(agent.color);
  });
});
