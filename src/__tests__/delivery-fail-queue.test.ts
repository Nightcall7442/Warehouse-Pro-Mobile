/**
 * «Не доставлено» и «Перенести» из очереди: время отметки и ключ повтора.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * Отметка «не доставлено», пролежавшая в очереди до вечера, уходила без
 * времени: сервер писал попытку временем приёма, и отчёт «сорвано в 19:40»
 * врал про курьера, который стоял у закрытого магазина в 11:15. И без ключа:
 * ответ пропал на EDGE — проход повторял запрос, и у заказа появлялась вторая
 * попытка, а у курьера — второй срыв в KPI.
 *
 * ── Как теперь ──────────────────────────────────────────────────────────────
 *
 * Обе отметки уходят с recordedAt = когда отмечено на телефоне и с
 * idempotencyKey = id записи очереди. Проверяется тело запроса, а не вызов
 * функции: ровно то, что видит сервер. Подменён только axios.
 *
 * Нарочные поломки: убрать recordedAt или idempotencyKey из
 * sendDeliveryAction — падают проход и «Повторить»; вернуть в
 * retryDeliveryAction свой вызов без них — падает «Повторить»; убрать
 * lat/lng из sendDeliveryAction — падает «точка из записи».
 */
jest.mock("axios", () => {
  const http = {
    interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } },
    get: jest.fn(),
    post: jest.fn(),
  };
  const stub = { create: () => http, isAxiosError: () => false };
  return { __esModule: true, default: stub, ...stub };
});
jest.mock("../storage", () => ({
  SecureStore: { getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(async () => {}), deleteItemAsync: jest.fn(async () => {}) },
}));

import { useOfflineStore, type OfflineDeliveryAction } from "../store/offline";
import { useAuthStore } from "../store/auth";

type Http = { post: jest.Mock };
const http = (require("axios") as { create: () => Http }).create();
/** Что ушло на сервер этой процедурой — тело tRPC ({ json }). */
const sent = (procedure: string) =>
  http.post.mock.calls.filter(([url]) => url === `/${procedure}`).map(([, body]) => (body as { json: unknown }).json);

const AT = "2026-10-21T06:15:00.000Z";
const entry = (id: string, action: OfflineDeliveryAction["action"], extra: Partial<OfflineDeliveryAction> = {}): OfflineDeliveryAction =>
  ({ id, action, createdAt: AT, synced: false, ownerId: 10, orderNumber: "ЗК-41", shopName: "Магазин у дома", ...extra });

beforeEach(() => {
  http.post.mockReset();
  http.post.mockResolvedValue({ status: 200, data: { result: { data: { json: null } } } });
  useAuthStore.setState({ user: { id: 10, name: "Курьер", role: "courier" } as never });
  useOfflineStore.setState({ orders: [], deliveryActions: [], loaded: true, syncingOrders: false, syncingActions: false });
});

describe("очередь отметок курьера", () => {
  it("проход: «не доставлено» и перенос уходят со временем отметки и ключом записи", async () => {
    useOfflineStore.setState({ deliveryActions: [
      entry("fail-0001-key", { type: "markFailed", orderId: 41, reasonCode: "shop_closed", note: "Сторож не пустил" }),
      entry("move-0002-key", { type: "reschedule", orderId: 42, date: "2026-10-23", reasonCode: "asked_reschedule" }),
    ] });

    await useOfflineStore.getState().syncDeliveryActions();

    expect(sent("courier.markFailed")).toEqual([
      { orderId: 41, reasonCode: "shop_closed", note: "Сторож не пустил", recordedAt: AT, idempotencyKey: "fail-0001-key" },
    ]);
    expect(sent("courier.reschedule")).toEqual([
      { orderId: 42, date: "2026-10-23", reasonCode: "asked_reschedule", recordedAt: AT, idempotencyKey: "move-0002-key" },
    ]);
    expect(useOfflineStore.getState().deliveryActions.every(a => a.synced)).toBe(true);
  });

  it("«Повторить» отвергнутой отметки шлёт то же время и тот же ключ", async () => {
    useOfflineStore.setState({ deliveryActions: [
      entry("fail-0003-key", { type: "markFailed", orderId: 41, reasonCode: "other", note: "Ремонт" }, { status: "failed", retryable: false, error: "Сервер отклонил" }),
      entry("move-0004-key", { type: "reschedule", orderId: 42, date: "2026-10-24" }, { status: "failed", retryable: false, error: "Сервер отклонил" }),
    ] });

    expect(await useOfflineStore.getState().retryDeliveryAction("fail-0003-key")).toBe(true);
    expect(await useOfflineStore.getState().retryDeliveryAction("move-0004-key")).toBe(true);

    expect(sent("courier.markFailed")).toEqual([
      { orderId: 41, reasonCode: "other", note: "Ремонт", recordedAt: AT, idempotencyKey: "fail-0003-key" },
    ]);
    expect(sent("courier.reschedule")).toEqual([
      { orderId: 42, date: "2026-10-24", recordedAt: AT, idempotencyKey: "move-0004-key" },
    ]);
  });

  /*
    Точка отметки (lib/mark-place) снята в момент нажатия и лежит в записи:
    очередь, дозвонившаяся вечером, шлёт ту точку, а не нынешнюю.
  */
  it("точка из записи уходит с «Доставлено», «Не доставлено» и переносом", async () => {
    const place = { lat: "41.31108100", lng: "69.27973700" };
    useOfflineStore.setState({ deliveryActions: [
      entry("markDel-41-1", { type: "markDelivered", orderId: 41, cashAmount: "1000", ...place }),
      entry("fail-0005-key", { type: "markFailed", orderId: 42, reasonCode: "shop_closed", ...place }),
      entry("move-0006-key", { type: "reschedule", orderId: 43, date: "2026-10-23", reasonCode: "asked_reschedule", ...place }),
    ] });

    await useOfflineStore.getState().syncDeliveryActions();

    expect(sent("courier.markDelivered")).toEqual([{ orderId: 41, cashAmount: "1000", recordedAt: AT, ...place }]);
    expect(sent("courier.markFailed")[0]).toMatchObject(place);
    expect(sent("courier.reschedule")[0]).toMatchObject(place);
  });

  it("запись прежней сборки — с текстом причины, без кода — уходит как была, но со временем и ключом", async () => {
    // Сервер сам переводит прежний текст в код (legacyFailReasonCode).
    useOfflineStore.setState({ deliveryActions: [
      entry("markFail-43-1729500000000", { type: "markFailed", orderId: 43, reason: "Магазин закрыт" }),
    ] });

    await useOfflineStore.getState().syncDeliveryActions();

    expect(sent("courier.markFailed")).toEqual([
      { orderId: 43, reason: "Магазин закрыт", recordedAt: AT, idempotencyKey: "markFail-43-1729500000000" },
    ]);
  });
});
