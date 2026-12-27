/**
 * Часы на экранах идут сами, без нового ответа сервера.
 *
 * Собранный код (React Compiler) запоминает new Date() при отрисовке один раз и
 * больше не пересчитывает, а вкладки не размонтируются. Со включённым слежением
 * программа живёт сутками — и утром «Мой день» показывал вчерашние заказы и
 * выручку как сегодняшние, «Деньги» считали месяц по день запуска, а «Команда»
 * держала «на связи» того, кто замолчал час назад.
 *
 * Нарочные поломки: в AgentHome вернуть dayKey(new Date()) — падает «Мой день»,
 * сложить дни недели от today — «график недели»; в AgentsPart отдать Date.now()
 * вместо now — «Команда»; убрать число из ключа dashboardKpis — «наутро без связи».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), canDismiss: () => true };
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Redirect: () => null,
  useRouter: () => mockRouter,
  get router() { return mockRouter; },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- настоящий зовёт раз на фокус
    useEffect(() => cb(), []);
  },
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
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));

import React from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import HomeScreen from "../../app/(tabs)/index";
import MoneyScreen from "../../app/(tabs)/money";
import TeamScreen from "../../app/(tabs)/team";
import PersonScreen from "../../app/team/[id]";
import { RouteStrip } from "../components/courier/RouteStrip";
import { StopCell, type StopCellProps } from "../components/courier/StopCell";
import { useGoodWords } from "../components/goods/good-words";
import { DayHead } from "../components/orders/DayHead";
import { useToday } from "../hooks/useToday";
import { useLangStore } from "../i18n";
import { officeAnswers } from "../__mocks__/office-answers";
import { flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const api = require("../api") as Record<string, jest.Mock>;
const iso = (when: string) => new Date(when).toISOString();

/** Поддельны только часы и таймеры, что повторяются: ответы сервера и отрисовка идут как всегда. */
const REAL = ["performance", "queueMicrotask", "nextTick", "hrtime", "setTimeout", "clearTimeout", "setImmediate", "clearImmediate", "requestAnimationFrame", "cancelAnimationFrame", "requestIdleCallback", "cancelIdleCallback"] as const;
const at = (when: string) => jest.useFakeTimers({ now: new Date(when), doNotFake: [...REAL] });
/** Прошло время; на экране — то, что было, и сервер отвечает то же самое. */
const later = async (when: string) => {
  await act(async () => {
    jest.setSystemTime(new Date(when).getTime() - 30_000);
    jest.advanceTimersByTime(30_000);
  });
  await settle();
};

beforeEach(async () => {
  await AsyncStorage.clear();
  useLangStore.setState({ lang: "ru" });
  mockParams = {};
  api.getNotificationCounts.mockResolvedValue({ unread: 0 });
  api.getMyCash.mockResolvedValue({ amount: 0, orders: 0, since: null });
  api.getVanStatus.mockResolvedValue({ enabled: false });
  api.getReceivablesAging.mockResolvedValue({ totalDebt: 0, debtorCount: 0, unattributed: 0, buckets: { d0_7: 0, d8_30: 0, d31_60: 0, d60plus: 0 }, shops: [] });
  api.getControlStatus.mockResolvedValue({ enabled: false, planAllows: true });
  api.getStockValue.mockResolvedValue({ totalCostValue: "0", totalRetailValue: "0", totalUnits: "0" });
  officeAnswers(api);
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

it("«Мой день»: наутро вчерашние заказы и выручка уже не сегодняшние", async () => {
  at("2026-12-26T18:40:00");
  signIn("agent", { name: "Рустам Каримов" });
  const order = (id: number, when: string) => ({ id, orderNumber: `ORD-${id}`, shopName: "Навруз", total: "100000", status: "new", createdAt: iso(when) });
  api.getMyOrders.mockResolvedValue([order(1, "2026-12-26T18:00:00"), order(2, "2026-12-26T11:00:00")]);
  const { container } = showScreen(<HomeScreen />);
  await waitFor(() => expect(flat(container)).toContain("Заказов2"));
  expect(container.textContent).toContain("Добрый вечер, Рустам · суббота, 26 декабря");

  await later("2026-12-27T08:05:00");
  expect(flat(container)).toContain("Заказов0");
  expect(screen.getByText("Сегодня заказов ещё нет")).toBeTruthy();
  expect(container.textContent).toContain("Доброе утро, Рустам · воскресенье, 27 декабря");
});

it("график недели: суммы без чисел остаются под своими днями, пока новых не пришло", async () => {
  at("2026-12-26T18:40:00");
  signIn("agent");
  api.getRevenueTrend.mockResolvedValue([1e6, 2e6, 3e6, 4e6, 5e6, 6e6, 7e6]);
  const { client } = showScreen(<HomeScreen />);
  const bars = async () => flat((await screen.findByText("Динамика продаж")).parentElement);
  expect(await bars()).toContain("вспнвтсрчтптсб");
  api.getRevenueTrend.mockRejectedValue(new Error("Network Error"));
  await later("2026-12-27T08:05:00");
  expect(await bars()).toContain("вспнвтсрчтптсб");

  api.getRevenueTrend.mockResolvedValue([2e6, 3e6, 4e6, 5e6, 6e6, 7e6, 0]);
  await act(async () => { await client.invalidateQueries({ queryKey: ["revenueTrend"] }); });
  expect(await bars()).toContain("пнвтсрчтптсбвс");
});

describe("наутро без связи вчерашнее число не стоит под словом «сегодня»", () => {
  const OFF = new Error("Network Error");
  const evening = async (role: string) => {
    at("2026-12-26T18:40:00");
    signIn(role);
    return flat.bind(null, showScreen(<HomeScreen />).container);
  };

  it("выручка фирмы", async () => {
    api.getDashboardKpis.mockResolvedValue({ todayOrders: 12, todayRevenue: 5_400_000, yesterdayOrders: 0, yesterdayRevenue: 0, deliveredToday: 3, deliveryPending: 4 });
    const text = await evening("ceo");
    await waitFor(() => expect(text()).toContain("Выручкасегодня5400000"));
    api.getDashboardKpis.mockRejectedValue(OFF);
    await later("2026-12-27T08:05:00");
    expect(text()).toContain("Выручкасегодня—Нетсвязи");
    expect(text()).toContain("Заказов—");
  });

  it("довезённое курьером; что везти — на месте", async () => {
    api.getCourierKpi.mockResolvedValue({ delivered: 9 });
    api.listMyDeliveries.mockResolvedValue([{ id: 1, orderNumber: "A", shopName: "Навруз", deliveryStatus: "assigned" }]);
    const text = await evening("courier");
    await waitFor(() => expect(text()).toContain("Доставленосегодня9из10Осталось1"));
    api.getCourierKpi.mockRejectedValue(OFF);
    await later("2026-12-27T08:05:00");
    expect(text()).toContain("Доставленосегодня—Осталось1");
  });

  it("полоска рейса", async () => {
    at("2026-12-26T18:40:00");
    api.getCourierKpi.mockResolvedValue({ delivered: 9 });
    const { container } = showScreen(<RouteStrip route={{ marked: [], onWay: [], toTake: [{ id: 1 } as never] }} loading={false} />);
    await waitFor(() => expect(flat(container)).toContain("Довезено9из10"));
    api.getCourierKpi.mockRejectedValue(OFF);
    await later("2026-12-27T08:05:00");
    expect(flat(container)).toContain("Осталось1");
  });
});

describe("кто на связи", () => {
  beforeEach(() => {
    at("2026-12-26T12:00:00");
    signIn("ceo");
    api.getEmployees.mockResolvedValue({ data: [{ id: 5, name: "Рустам", role: "agent", phone: null, avatar: null, status: "active" }], total: 1 });
    api.getAgentLocations.mockResolvedValue([{ id: 1, agentId: 5, lat: "1", lng: "1", createdAt: iso("2026-12-26T11:50:00"), at: iso("2026-12-26T11:50:00"), batteryLevel: 80 }]);
  });

  it("«Команда»: замолчал — через четверть часа уже не «на связи», хотя ответ сервера тот же", async () => {
    showScreen(<TeamScreen />);
    const row = await screen.findByTestId("team-agent-5");
    await waitFor(() => expect(flat(row)).toContain("насвязи"));
    expect(flat(screen.getByTestId("team-day"))).toContain("Насвязи1из1");

    await later("2026-12-26T12:06:00");
    expect(flat(row)).toContain("связьбылав11:50");
    expect(flat(screen.getByTestId("team-day"))).toContain("Насвязи0из1");
  });

  it("страница сотрудника: то же, и точки на ней спрашиваются, пока смотрят", async () => {
    mockParams = { id: "5" };
    api.getSalaryOf.mockReturnValue(new Promise(() => {}));
    const { container } = showScreen(<PersonScreen />);
    await waitFor(() => expect(flat(container)).toContain("насвязи"));
    const asked = api.getAgentLocations.mock.calls.length;

    await later("2026-12-26T12:06:00");
    expect(flat(container)).toContain("связьбылав11:50");
    expect(api.getAgentLocations.mock.calls.length).toBeGreaterThan(asked);
    await later("2026-12-27T09:00:00");
    expect(flat(container)).toContain("связьбылавчерав11:50");
  });
});

it("«Деньги»: месяц считается по сегодня, а первого числа начинается новый", async () => {
  at("2026-12-26T18:00:00");
  signIn("ceo");
  // Прибыль здесь ни при чём: смотрим, за какой срок её спросили.
  api.getPnl.mockReturnValue(new Promise(() => {}));
  const { container } = showScreen(<MoneyScreen />);
  await waitFor(() => expect(api.getPnl).toHaveBeenLastCalledWith("2026-12-01", "2026-12-26"));
  expect(flat(container)).toContain("декабрь");

  await later("2026-12-27T09:00:00");
  expect(api.getPnl).toHaveBeenLastCalledWith("2026-12-01", "2026-12-27");
  await later("2027-01-01T09:00:00");
  expect(api.getPnl).toHaveBeenLastCalledWith("2027-01-01", "2027-01-01");
  expect(flat(container)).toContain("январь");
});

it("лента заказов: «Сегодня» наутро становится «Вчера», потом — числом", async () => {
  at("2026-12-26T23:50:00");
  render(<DayHead at={new Date("2026-12-26T10:00:00")} count={3} sum={null} />);
  expect(screen.getByRole("heading").textContent).toBe("Сегодня");
  await later("2026-12-27T00:01:00");
  expect(screen.getByRole("heading").textContent).toBe("Вчера");
  await later("2026-12-28T09:00:00");
  expect(screen.getByRole("heading").textContent).toBe("26 декабря, сб");
});

it.each([false, true])("курьер: обещанный час прошёл — опоздание названо, пока он смотрит на рейс (развёрнута: %s)", async open => {
  at("2026-12-26T12:58:00");
  const order = { id: 1, orderNumber: "ORD-1", status: "processing", deliveryStatus: "out_for_delivery", total: "100", paidTotal: "0", shopName: "Лавка", items: [], deliveredAt: null, promisedDeliveryAt: iso("2026-12-26T13:00:00") };
  const props = { item: { type: "stop", key: "s-1", part: "way", order, n: 1, next: true, open, first: true, last: true }, km: null, busy: undefined, on: {} } as unknown as StopCellProps;
  const { container } = render(<StopCell {...props} />);
  expect(container.textContent).toContain("Привезти сегодня, 13:00");
  await later("2026-12-26T13:02:00");
  expect(container.textContent).toContain("Обещали сегодня, 13:00");
});

it("уценка кончилась в полночь — «продать первым» с товара снято", async () => {
  at("2026-12-26T20:00:00");
  const milk = { id: 1, name: "Молоко", unit: "шт", unitPrice: "9000", basePrice: "12000", available: "5", tiers: null, markdown: { price: "9000", endsOn: "2026-12-26" } };
  const { result } = renderHook(() => useGoodWords(milk as never, 1));
  expect(result.current.state).toBe("Продать первым");
  await later("2026-12-27T07:00:00");
  expect(result.current).toMatchObject({ state: "В наличии", until: null, was: null });
});

describe("часы одни на всех", () => {
  const Day = () => <>{useToday()}</>;

  it("сорок строк — одна подписка, и та снята вместе с последней", () => {
    at("2026-12-26T12:00:00");
    const remove = jest.fn();
    const on = jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove } as never);
    const { rerender, unmount } = render(<>{Array.from({ length: 40 }, (_, i) => <Day key={i} />)}</>);
    expect([on.mock.calls.length, jest.getTimerCount()]).toEqual([1, 1]);
    rerender(<Day key={0} />);
    expect(remove).not.toHaveBeenCalled();
    unmount();
    expect([remove.mock.calls.length, jest.getTimerCount()]).toEqual([1, 0]);
  });

  it("вернулись в приложение — новый день виден сразу, таймера не ждём", () => {
    at("2026-12-26T22:00:00");
    let back = (_: string) => {};
    jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, fn: typeof back) => { back = fn; return { remove: () => {} }; }) as never);
    const { container } = render(<Day />);
    jest.setSystemTime(new Date("2026-12-27T07:00:00"));
    act(() => back("background"));
    expect(container.textContent).toBe("2026-12-26");
    act(() => back("active"));
    expect(container.textContent).toBe("2026-12-27");
  });
});
