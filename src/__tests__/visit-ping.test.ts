/**
 * Отметка визита ставит точку на карту слежения — и никогда не мешает отметке.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * В agent_locations писали только фоновый сбор и вкладка «GPS», которую агент
 * жмёт руками. У агента с выключенным фоновым сбором визит отмечался, а на
 * карте у начальника не появлялось ничего: ни точки, ни маршрута. Тот видел
 * «визитов сегодня: 12» и пустую карту.
 *
 * От этих же точек зависит проверка на подлог: она сверяет расстояние до
 * магазина по точкам за день. Нет точек — сверять нечего, и отметка «был у
 * магазина» ничем не подтверждена.
 *
 * ── Что здесь проверяется ───────────────────────────────────────────────────
 *
 * Не столько отправка, сколько её БЕЗВРЕДНОСТЬ. Визит к моменту вызова уже
 * отмечен, и эта дописка не должна ни падать наружу, ни висеть, ни показывать
 * системное окно доступа поверх успешного действия. Всё это ломает работу
 * агента ради дополнения к ней.
 */
import { sendVisitPing } from "../lib/visit-ping";

const mockGetForegroundPermissionsAsync = jest.fn();
const mockRequestForegroundPermissionsAsync = jest.fn();
const mockGetCurrentPositionAsync = jest.fn();
const mockGetLastKnownPositionAsync = jest.fn();
const mockHasServicesEnabledAsync = jest.fn();
const mockGetBatteryLevelAsync = jest.fn();
const mockSend = jest.fn();

jest.mock("expo-location", () => ({
  getForegroundPermissionsAsync: (...a: unknown[]) => mockGetForegroundPermissionsAsync(...a),
  requestForegroundPermissionsAsync: (...a: unknown[]) => mockRequestForegroundPermissionsAsync(...a),
  getCurrentPositionAsync: (...a: unknown[]) => mockGetCurrentPositionAsync(...a),
  getLastKnownPositionAsync: (...a: unknown[]) => mockGetLastKnownPositionAsync(...a),
  hasServicesEnabledAsync: (...a: unknown[]) => mockHasServicesEnabledAsync(...a),
  Accuracy: { Balanced: 3, High: 4 },
}));
jest.mock("expo-battery", () => ({
  getBatteryLevelAsync: (...a: unknown[]) => mockGetBatteryLevelAsync(...a),
}));
// Что с точкой дальше — на диск и в сеть — проверяет gps-buffer.test.
jest.mock("../lib/track-points", () => ({ sendPoints: (...a: unknown[]) => mockSend(...a) }));

const TAKEN = Date.parse("2026-12-24T06:30:00.000Z");
const position = {
  coords: { latitude: 41.31, longitude: 69.24, accuracy: 12 },
  timestamp: TAKEN,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGetForegroundPermissionsAsync.mockResolvedValue({ status: "granted" });
  mockGetCurrentPositionAsync.mockResolvedValue(position);
  mockGetLastKnownPositionAsync.mockResolvedValue(null);
  mockHasServicesEnabledAsync.mockResolvedValue(true);
  mockGetBatteryLevelAsync.mockResolvedValue(0.73);
  mockSend.mockResolvedValue({ state: "sent" });
});

describe("подменённые координаты", () => {
  it("признак mocked от системы доходит до сервера", async () => {
    mockGetCurrentPositionAsync.mockResolvedValue({ ...position, mocked: true });
    await sendVisitPing();
    expect(mockSend.mock.calls[0][0].mocked).toBe(true);
  });

  it("без признака — false, а не undefined-как-повезёт", async () => {
    await sendVisitPing();
    expect(mockSend.mock.calls[0][0].mocked).toBe(false);
  });
});

describe("точка при отметке визита", () => {
  it("уходит с координатами, точностью и зарядом", async () => {
    await sendVisitPing();

    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0]).toMatchObject({
      lat: 41.31, lng: 69.24, accuracy: 12,
      // Заряд — процентами: телефон, севший посреди смены, перестанет слать
      // точки, и увидеть это надо до того, как агент пропал.
      batteryLevel: 73,
      // Время съёмки: точка, пролежавшая без связи, должна встать на карту туда,
      // где агент был, а не туда, где телефон дозвонился.
      recordedAt: "2026-12-24T06:30:00.000Z",
    });
  });

  it("под крышей спутников нет — берётся недавнее место, с его собственным временем", async () => {
    /*
      Визит отмечают ВНУТРИ магазина. Точки не было, и проверять «был у
      магазина» оказывалось не по чему — у того, кто честно зашёл.
    */
    mockGetCurrentPositionAsync.mockRejectedValue(new Error("unavailable"));
    mockGetLastKnownPositionAsync.mockResolvedValue({ ...position, timestamp: TAKEN - 90_000 });
    await sendVisitPing();
    expect(mockSend.mock.calls[0][0]).toMatchObject({ lat: 41.31, recordedAt: "2026-12-24T06:28:30.000Z" });
    // Давнее или грубое место — уже другой магазин: такое система не вернёт.
    expect(mockGetLastKnownPositionAsync).toHaveBeenCalledWith({ maxAge: 180_000, requiredAccuracy: 200 });
  });

  it("включить геолокацию поверх отмеченного визита не предлагает", async () => {
    await sendVisitPing();
    expect(mockGetCurrentPositionAsync.mock.calls[0][0].mayShowUserSettingsDialog).toBe(false);
  });

  it("без разрешения молчит и НЕ спрашивает его", async () => {
    /*
      Системное окно доступа поверх только что отмеченного визита читается как
      сбой: агент нажал «готово», а ему задают вопрос. Согласие берут на
      вкладке «GPS» и при первом запуске — там оно к месту.
    */
    mockGetForegroundPermissionsAsync.mockResolvedValue({ status: "denied" });

    await sendVisitPing();

    expect(mockRequestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(mockGetCurrentPositionAsync).not.toHaveBeenCalled();
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("отказ определения не выходит наружу", async () => {
    // Визит уже отмечен. Упади это исключением — оно всплыло бы в обработчике
    // успеха мутации и превратило бы удачную отметку в красное сообщение.
    mockGetCurrentPositionAsync.mockRejectedValue(new Error("GPS unavailable"));

    await expect(sendVisitPing()).resolves.toBeUndefined();
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("отказ отправки не выходит наружу", async () => {
    mockSend.mockRejectedValue(new Error("SQLITE_FULL"));

    await expect(sendVisitPing()).resolves.toBeUndefined();
  });

  it("недоступный заряд не отменяет точку", async () => {
    // На части устройств уровень заряда не читается вовсе. Точка от этого не
    // становится менее нужной.
    mockGetBatteryLevelAsync.mockRejectedValue(new Error("no battery api"));

    await sendVisitPing();

    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0].batteryLevel).toBeUndefined();
  });

  it("не ждёт координат дольше десяти секунд", async () => {
    /*
      Агент в подвале магазина ждать не должен: визит отмечен, и «крутилка»
      сверх этого читается как зависшее приложение.
    */
    jest.useFakeTimers();
    mockGetCurrentPositionAsync.mockReturnValue(new Promise(() => {}));

    const done = sendVisitPing();
    await Promise.resolve();
    jest.advanceTimersByTime(10_000);

    await expect(done).resolves.toBeUndefined();
    expect(mockSend).not.toHaveBeenCalled();
    jest.useRealTimers();
  });
});
