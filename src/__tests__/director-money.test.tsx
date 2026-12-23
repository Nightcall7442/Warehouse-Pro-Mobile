/**
 * «Деньги» директора и зарплаты команды.
 *
 * Нарочные поломки: показать убыток со знаком минус рядом со словом «Убыток» —
 * падает «убыток»; спросить деньги на руках при выключенном контроле — падает
 * «контроль выключен»; назвать сбой долгов «Долгов нет» — падает «сбой».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
const mockRedirect = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Redirect: (p: { href: string }) => { mockRedirect(p.href); return null; },
  useRouter: () => mockRouter,
  router: mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- настоящий зовёт раз на фокус
    useEffect(() => cb(), []);
  },
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../api", () => ({
  getPnl: jest.fn(), getReceivablesAging: jest.fn(), getControlStatus: jest.fn(), getFieldMoney: jest.fn(), getStockValue: jest.fn(), getExpirySummary: jest.fn(), getSalaryReport: jest.fn(), getTeamPayouts: jest.fn(),
}));

import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import MoneyScreen from "../../app/(tabs)/money";
import SalariesScreen from "../../app/money/salaries";
import { flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";
import { useLangStore } from "../i18n";
import { monthSpan } from "../lib/months";
import { useOrderView } from "../store/order-view";

const api = require("../api") as Record<string, jest.Mock>;
const OFF = new Error("Network Error");
const part = (over: object = {}) => ({ revenue: 100e6, discount: 0, orderCount: 10, cogs: 70e6, grossProfit: 30e6, grossMarginPct: 30, purchaseExpenses: 5e6, payrollExpenses: 10e6, operatingExpenses: 15e6, netProfit: 15e6, netMarginPct: 15, ...over });
const pnl = (now: object = {}, before: object | null = {}, change: number | null = 25) => ({ current: part(now), previous: before && part(before), deltas: { revenue: null, grossProfit: null, operatingExpenses: null, netProfit: change }, series: { granularity: "day", points: [] }, prevPeriod: before && { from: "2026-11-07", to: "2026-11-30" } });
const NOTHING = { debtorCount: 0, totalDebt: 0, unattributed: 0, buckets: { d0_7: 0, d8_30: 0, d31_60: 0, d60plus: 0 }, shops: [] };
const row = (agentId: number, agentName: string, totalSalary: number) => ({ agentId, agentName, role: "agent", totalSalary });

beforeEach(() => {
  useLangStore.setState({ lang: "ru" });
  signIn("ceo");
  mockParams = {};
  mockRedirect.mockClear(); mockRouter.push.mockClear(); mockRouter.navigate.mockClear();
  api.getPnl.mockReset().mockResolvedValue(pnl());
  api.getReceivablesAging.mockReset().mockResolvedValue(NOTHING);
  api.getControlStatus.mockReset().mockResolvedValue({ enabled: false, planAllows: true });
  api.getFieldMoney.mockReset().mockResolvedValue({ onHands: [{ userId: 21, name: "Санжар", role: "courier", amount: 2e6, orders: 3 }], awaiting: { count: 4, total: 9e6, oldestAt: null } });
  api.getStockValue.mockReset().mockResolvedValue({ totalCostValue: "80000000", totalRetailValue: "120000000", totalUnits: "5" });
  api.getExpirySummary.mockReset().mockResolvedValue({ riskCount: 0, riskSale: 0, expiredCount: 0, expiredSale: 0 });
  api.getSalaryReport.mockReset().mockResolvedValue([row(5, "Рустам", 4e6), row(6, "Дилфуза", 3e6), row(7, "Шахзод", 2e6)]);
  api.getTeamPayouts.mockReset().mockResolvedValue([{ userId: 5, amount: "1000000" }, { userId: 6, amount: "3000000" }, { userId: 7, amount: "2500000" }]);
});

describe("«Деньги»", () => {
  it.each(["operator", "supervisor", "agent"])("роли %s не открываются: прибыль — только директору", (role) => {
    signIn(role);
    showScreen(<MoneyScreen />);
    expect(mockRedirect).toHaveBeenCalledWith("/");
    expect(api.getPnl).not.toHaveBeenCalled();
  });

  it("прибыль, на сколько изменилась и с каким сроком сравнили", async () => {
    const { container } = showScreen(<MoneyScreen />);
    expect((await screen.findAllByText("Чистая прибыль")).length).toBeGreaterThan(0);
    expect(screen.getByTestId("profit-change").textContent).toBe("25%");
    expect(flat(container)).toContain("7–30ноябрябыло15млн");
  });

  it("убыток: слово уже сказало знак — минуса рядом нет", async () => {
    api.getPnl.mockResolvedValue(pnl({ netProfit: -3_200_000 }, { netProfit: -1_000_000 }, -220));
    const { container } = showScreen(<MoneyScreen />);
    await waitFor(() => expect(flat(container)).toContain("Убыток220%3200000"));
    expect(flat(container)).not.toMatch(/[-−]3200000/);
    expect(flat(container)).toContain("7–30ноябрябылубыток1млн");
  });

  it("другой месяц спрашивается целиком; вперёд сегодняшнего не уйти", async () => {
    showScreen(<MoneyScreen />);
    await waitFor(() => expect(api.getPnl).toHaveBeenLastCalledWith(monthSpan(0).from, monthSpan(0).to));
    fireEvent.click(screen.getByTestId("month-next"));
    fireEvent.click(screen.getByTestId("month-prev"));
    await waitFor(() => expect(api.getPnl).toHaveBeenLastCalledWith(monthSpan(1).from, monthSpan(1).to));
    expect(api.getSalaryReport).toHaveBeenLastCalledWith(1);
    // Долги — всегда на сейчас: второй раз их не спрашивают.
    expect(api.getReceivablesAging).toHaveBeenCalledTimes(1);
  });

  it("контроль денег выключен — «на руках» не спрашиваем: сервер откажет", async () => {
    showScreen(<MoneyScreen />);
    await screen.findByTestId("money-stock");
    await settle();
    expect(api.getFieldMoney).not.toHaveBeenCalled();
    expect(screen.queryByTestId("money-hands")).toBeNull();
  });

  it("включён — у кого на руках и что ждёт расчёта; ведёт к этим заказам", async () => {
    api.getControlStatus.mockResolvedValue({ enabled: true, planAllows: true });
    showScreen(<MoneyScreen />);
    expect(flat(await screen.findByTestId("money-hands"))).toContain("2000000сумСанжар");
    fireEvent.click(screen.getByTestId("money-awaiting"));
    expect(useOrderView.getState().view).toBe("money");
    expect(mockRouter.navigate).toHaveBeenCalledWith("/(tabs)/orders");
  });

  it("сбой — не «Долгов нет» и не нулевая прибыль", async () => {
    for (const fn of ["getPnl", "getReceivablesAging", "getSalaryReport"]) api[fn].mockRejectedValue(OFF);
    showScreen(<MoneyScreen />);
    for (const text of ["Не удалось посчитать прибыль", "Не удалось загрузить долги", "Не удалось загрузить зарплаты"]) expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByText("Долгов нет")).toBeNull();
  });

  it("зарплаты: сколько осталось выдать; ведут на свой месяц", async () => {
    showScreen(<MoneyScreen />);
    const door = await screen.findByTestId("money-salaries");
    await waitFor(() => expect(flat(door)).toContain("осталосьвыдать3млн"));
    fireEvent.click(door);
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/money/salaries", params: { back: "0" } });
  });
});

describe("«Зарплаты»", () => {
  it("кому сколько: недоданное, полностью и лишнее — словами", async () => {
    showScreen(<SalariesScreen />);
    await waitFor(() => expect(flat(screen.getByTestId("salary-5"))).toContain("выдано1000000"));
    expect(flat(screen.getByTestId("salary-6"))).toContain("выданополностью");
    expect(flat(screen.getByTestId("salary-7"))).toContain("выданолишнего500000");
    expect(flat(screen.getByTestId("salary-sum"))).toBe("Начислено9млнВыдано6,5млнОсталось3млн");
    fireEvent.click(screen.getByTestId("salary-5"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/team/[id]", params: { id: "5" } });
  });

  it("выдачи не загрузились — прочерк, а не «выдано 0»", async () => {
    api.getTeamPayouts.mockRejectedValue(OFF);
    showScreen(<SalariesScreen />);
    await waitFor(() => expect(flat(screen.getByTestId("salary-sum"))).toBe("Начислено9млнВыдано—Осталось—"));
  });

  it("чужой роли не открываются", () => {
    signIn("supervisor");
    showScreen(<SalariesScreen />);
    expect(mockRedirect).toHaveBeenCalledWith("/");
    expect(api.getSalaryReport).not.toHaveBeenCalled();
  });
});
