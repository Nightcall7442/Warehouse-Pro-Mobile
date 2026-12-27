/**
 * «Команда» директора и страница сотрудника.
 *
 * Нарочные поломки: показать «заказов нет», когда ответ не пришёл, — падает
 * «не загрузилось»; считать остаток зарплаты без выдач — падает «выдачи не
 * загрузились»; пустить на страницу супервайзера — падает «чужой роли».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canDismiss: () => true };
const mockRedirect = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Redirect: (p: { href: string }) => { mockRedirect(p.href); return null; },
  useRouter: () => mockRouter,
  get router() { return mockRouter; },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- настоящий зовёт раз на фокус
    useEffect(() => cb(), []);
  },
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../api", () => ({
  getEmployees: jest.fn(), getAgentDays: jest.fn(), getPlans: jest.fn(), getAgentLocations: jest.fn(), getPlanForecast: jest.fn(),
  getTeamAgents: jest.fn(), getTeamCouriers: jest.fn(), getAgentDetail: jest.fn(), getCourierDetail: jest.fn(), getSalaryOf: jest.fn(), getTeamPayouts: jest.fn(),
}));

import React from "react";
import { Linking } from "react-native";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import PersonScreen from "../../app/team/[id]";
import TeamScreen from "../../app/(tabs)/team";
import { CALM } from "../__mocks__/office-answers";
import { flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";
import { useLangStore } from "../i18n";
import { useOrderView } from "../store/order-view";

const api = require("../api") as Record<string, jest.Mock>;
const OFF = new Error("Network Error");
const person = (id: number, name: string, role: string, phone: string | null = null) => ({ id, name, role, phone, avatar: null, status: "active" });
const PEOPLE = [person(5, "Рустам", "agent", "+998 90 111 22 33"), person(6, "Дилфуза", "agent"), person(21, "Санжар", "courier", "+998 90 777 00 11"), person(4, "Нигора", "operator")];
const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
const KPI = { kpiScore: 78, kpiGrade: "B", totalPlans: 40, visitedPlans: 30, skippedPlans: 1, visitCompletionRate: 75, orderCount: 12, revenue: 74_000_000, avgOrderValue: 6_166_666, returnCount: 2, returnRate: 1, assignedShops: 9, totalDebt: 0, debtCollectionRate: 0, targetRevenue: 0, targetProgress: 0 };
const SALARY = { agentName: "Рустам", period: "month", baseSalary: 3_000_000, commissionRate: 2, salesAmount: 74_000_000, commissionAmount: 1_480_000, productRateCount: 0, kpiScore: 78, courierPayMode: "per_delivery", deliveryRate: 0, deliveredCount: 0, deliveredAmount: 0, deliveryPay: 0, mealAllowance: 0, travelAllowance: 0, workDays: 0, allowancePay: 0, totalSalary: 4_180_000,
  breakdown: { base: 3_000_000, commission: 1_480_000, fraudDeduction: 0, cashShortage: -300_000, delivery: 0, allowance: 0 } };

beforeEach(() => {
  useLangStore.setState({ lang: "ru" });
  signIn("ceo");
  mockParams = {};
  mockRedirect.mockClear(); mockRouter.push.mockClear(); mockRouter.dismissTo.mockClear();
  api.getEmployees.mockReset().mockResolvedValue({ data: PEOPLE, total: 4 });
  api.getAgentDays.mockReset().mockResolvedValue([{ agentId: 5, agentName: "Рустам", orderCount: 2, totalValue: "3400000" }]);
  api.getPlans.mockReset().mockResolvedValue([{ id: 1, agentId: 5, status: "visited", planDate: "", shopId: 3, shopName: "Барака", visitedAt: minutesAgo(5), hasOrder: false, noOrderReason: "closed" }, { id: 2, agentId: 5, status: "planned", planDate: "", shopName: "Навруз" }]);
  api.getAgentLocations.mockReset().mockResolvedValue([{ id: 1, agentId: 5, lat: "1", lng: "1", createdAt: minutesAgo(1), at: minutesAgo(1), batteryLevel: 12 }]);
  api.getPlanForecast.mockReset().mockResolvedValue(CALM.getPlanForecast);
  api.getTeamAgents.mockReset().mockResolvedValue([{ agentId: 6, agentName: "Дилфуза", ...KPI, revenue: 1_000_000 }, { agentId: 5, agentName: "Рустам", ...KPI }]);
  api.getTeamCouriers.mockReset().mockResolvedValue([]);
  api.getAgentDetail.mockReset().mockResolvedValue(KPI);
  api.getCourierDetail.mockReset().mockResolvedValue({ stats: { courierId: 21, courierName: "Санжар", delivered: 0, failed: 0, returned: 0, deliveredAmount: 0, cashCollected: 0, workDays: 0, successRate: 100 } });
  api.getSalaryOf.mockReset().mockResolvedValue(SALARY);
  api.getTeamPayouts.mockReset().mockResolvedValue([{ userId: 5, amount: "1000000.00" }, { userId: 6, amount: "5" }]);
});

describe("вкладка «Команда»", () => {
  it("чужой роли не показывается и ничего не спрашивает", () => {
    signIn("supervisor");
    showScreen(<TeamScreen />);
    expect(mockRedirect).toHaveBeenCalledWith("/");
    expect(api.getEmployees).not.toHaveBeenCalled();
  });

  it("сегодня: кто на связи, визиты, заказы и сумма; строка ведёт к человеку", async () => {
    showScreen(<TeamScreen />);
    const row = await screen.findByTestId("team-agent-5");
    await waitFor(() => expect(flat(row)).toContain("визиты1из2·2заказа"));
    expect(flat(row)).toContain("насвязи·заряд12%");
    // На узком телефоне с крупным шрифтом «2 заказа» уходило в многоточие.
    expect(getComputedStyle(screen.getByText(/^визиты 1 из 2/)).whiteSpace).not.toBe("nowrap");
    expect(flat(row)).toContain("3,4млн");
    expect(flat(screen.getByTestId("team-agent-6"))).toContain("заказовнет");
    expect(flat(screen.getByTestId("team-day"))).toBe("Насвязи1из2Визиты1из2Заказы2");
    fireEvent.click(row);
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/team/[id]", params: { id: "5" } });
  });

  it("не загрузилось — прочерк и молчание, а не «заказов нет» и «связи не было»", async () => {
    for (const fn of ["getAgentDays", "getPlans", "getAgentLocations"]) api[fn].mockRejectedValue(OFF);
    showScreen(<TeamScreen />);
    const row = await screen.findByTestId("team-agent-5");
    await settle();
    expect(flat(row)).not.toMatch(/заказовнет|связи/);
    expect(flat(screen.getByTestId("team-day"))).toBe("Насвязи—из2Визиты—Заказы—");
  });

  it("список людей не пришёл — сбой, а не «агентов нет»", async () => {
    api.getEmployees.mockRejectedValue(OFF);
    showScreen(<TeamScreen />);
    expect(await screen.findByText("Не удалось загрузить команду")).toBeTruthy();
    expect(screen.queryByText("Агентов пока нет")).toBeNull();
  });

  it("месяц: сверху — кто больше продал; у кого есть план, тот с прогнозом", async () => {
    api.getPlanForecast.mockResolvedValue({ ...CALM.getPlanForecast, agents: [{ userId: 5, name: "Рустам", planStart: null, fact: 1, plan: 150e6, forecast: 95e6, forecastPct: 63, needPerDay: 1, tone: "red" }] });
    const { container } = showScreen(<TeamScreen />);
    fireEvent.click(await screen.findByText("Месяц"));
    expect(await screen.findByText("Не дотянет")).toBeTruthy();
    const text = flat(container);
    expect(text.indexOf("Рустам")).toBeLessThan(text.indexOf("Дилфуза"));
    expect(text).toContain("KPI78");
  });

  it("месяц: кто ещё не начинал — «нет данных», а не «KPI 0»", async () => {
    api.getTeamAgents.mockResolvedValue([{ agentId: 6, agentName: "Дилфуза", ...KPI, kpiScore: 0, kpiGrade: "F", totalPlans: 0, orderCount: 0, revenue: 0 }, { agentId: 5, agentName: "Рустам", ...KPI }]);
    const { container } = showScreen(<TeamScreen />);
    fireEvent.click(await screen.findByText("Месяц"));
    expect(await screen.findByText("нет данных")).toBeTruthy();
    expect(flat(container)).toContain("KPI78");
    expect(flat(container)).not.toContain("KPI0");
  });

  it("все сотрудники: звонок по нажатию на трубку, без номера трубки нет", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined as never);
    showScreen(<TeamScreen />);
    fireEvent.click(await screen.findByText("Все"));
    fireEvent.click(await screen.findByTestId("call-5"));
    expect(open).toHaveBeenCalledWith("tel:+998901112233");
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.queryByTestId("call-4")).toBeNull();
  });
});

describe("страница сотрудника", () => {
  const open = (id: number) => { mockParams = { id: String(id) }; return showScreen(<PersonScreen />); };

  it("чужой роли не открывается: на ней зарплата", () => {
    signIn("operator");
    open(5);
    expect(mockRedirect).toHaveBeenCalledWith("/");
    expect(api.getSalaryOf).not.toHaveBeenCalled();
  });

  it("агент: работа за месяц, визиты с причиной «без заказа», его заказы", async () => {
    const { container } = open(5);
    await waitFor(() => expect(flat(screen.getByTestId("person-figures"))).toBe("Визиты30из40Возвраты2KPI78·B"));
    expect(flat(container)).toContain("Долгзакреплённыхмагазинов·9Долговнет");
    expect(await screen.findByText(/без заказа:/)).toBeTruthy();
    fireEvent.click(screen.getByText("Заказы"));
    expect(useOrderView.getState()).toMatchObject({ view: "all", agent: { id: 5, name: "Рустам" } });
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/(tabs)/orders");
  });

  it("зарплата: вычет назван, части сходятся с итогом, выданное вычтено", async () => {
    open(5);
    const sheet = await screen.findByTestId("salary-of");
    await waitFor(() => expect(flat(sheet)).toContain("Осталосьвыдать3180000"));
    expect(flat(sheet)).toMatch(/Недостача,удержано−300000/);
    expect(flat(sheet)).toContain("Начислено4180000");
    expect(3_000_000 + 1_480_000 - 300_000).toBe(SALARY.totalSalary);
    expect(flat(sheet)).toContain("Выдано1000000");
  });

  it("выдачи не загрузились — остаток не выдумываем", async () => {
    api.getTeamPayouts.mockRejectedValue(OFF);
    open(5);
    expect(await screen.findByText("Выдачи не загрузились")).toBeTruthy();
    expect(screen.queryByText("Осталось выдать")).toBeNull();
  });

  it("курьер без доставок: «успешных» — прочерк, а не 100%; звонок — в шапке", async () => {
    open(21);
    await waitFor(() => expect(flat(screen.getByTestId("person-figures"))).toBe("Сорвано0Свозвратом0Успешных—"));
    expect(screen.getByTestId("person-call")).toBeTruthy();
    expect(screen.queryByText("Визиты сегодня")).toBeNull();
    expect(api.getAgentDetail).not.toHaveBeenCalled();
  });

  it("человека нет в списке — так и сказано; список не пришёл — сбой", async () => {
    const lost = open(99);
    expect(await screen.findByText("Сотрудника нет в списке")).toBeTruthy();
    lost.unmount();
    api.getEmployees.mockRejectedValue(OFF);
    open(5);
    expect(await screen.findByText("Не удалось загрузить сотрудника")).toBeTruthy();
  });
});
