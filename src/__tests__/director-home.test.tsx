/**
 * Главная директора и оператора: день фирмы, что ждёт решения, план месяца.
 *
 * Нарочные поломки: отклонять без вопроса — падает «отклонить спрашивает»;
 * спрятать сбой возвратов — падает «всё разобрано — не догадка»; показать
 * «0 сум» без связи — падает «прочерк»; считать «+100%» от нулевого вчера —
 * падает «вчера продаж не было».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({
  Redirect: () => null,
  useRouter: () => mockRouter,
  router: mockRouter,
  useLocalSearchParams: () => ({}),
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- настоящий зовёт раз на фокус
    useEffect(() => cb(), []);
  },
}));
jest.mock("../api", () => {
  const fns: Record<string, jest.Mock> = {};
  return new Proxy(fns, { get(target, name: string) { if (name === "__esModule") return true; return (target[name] ??= jest.fn(async () => [])); } });
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));

import React from "react";
import { Alert } from "react-native";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { CALM, officeAnswers } from "../__mocks__/office-answers";
import { answer, flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";
import { useLangStore } from "../i18n";
import { useOrderView } from "../store/order-view";

const api = require("../api") as Record<string, jest.Mock>;
const OFF = new Error("Network Error");
const held = (id: number, over: object = {}) => ({ id, orderNumber: `ЗК-${id}`, status: "pending", total: "2150000", createdAt: new Date().toISOString(), shopId: id, shopName: `Лавка ${id}`, agentName: "Рустам", courierName: null, paymentMethod: "debt", deliveryStatus: null, holdReason: "Скидка 12% выше порога 10% для полевых сотрудников", ...over });
const kpis = (over: object) => ({ ...CALM.getDashboardKpis, ...over });
const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});

function home(role = "ceo") {
  signIn(role);
  const Home = require("../../app/(tabs)/index").default;
  return showScreen(<Home />);
}

beforeAll(() => { require("../../app/(tabs)/index"); }, 60_000);
beforeEach(() => {
  useLangStore.setState({ lang: "ru" });
  useOrderView.setState({ view: "all", agent: null });
  officeAnswers(api);
  for (const name of ["getSmartAlerts", "getDashboardTrends", "getDashboardStatusBreakdown", "getDashboardActivity", "getActiveAnnouncements"]) api[name].mockReset().mockResolvedValue([]);
  api.getReceivablesAging.mockReset().mockResolvedValue({ totalDebt: 0, debtorCount: 0, shops: [] });
  api.getNotificationCounts.mockReset().mockResolvedValue({ unread: 0 });
  api.setOrderStatus.mockReset().mockResolvedValue(undefined);
  mockRouter.push.mockClear(); mockRouter.navigate.mockClear(); alert.mockClear();
});

it("директор берёт заказ прямо с главной", async () => {
  home();
  fireEvent.click(await screen.findByText("Новый заказ"));
  expect(mockRouter.push).toHaveBeenLastCalledWith("/order/new");
});

describe("ждёт вашего решения", () => {
  it("заказ с причиной; «Подтвердить» пускает его в работу", async () => {
    api.getCompanyOrders.mockResolvedValue({ data: [held(7)], total: 1 });
    home();
    expect((await screen.findByTestId("hold-7")).textContent).toContain("Скидка 12% при пороге 10%");
    fireEvent.click(screen.getByTestId("hold-yes-7"));
    await waitFor(() => expect(api.setOrderStatus).toHaveBeenCalledWith(7, "new"));
    expect(alert).not.toHaveBeenCalled();
    expect(await screen.findByText("Подтверждён")).toBeTruthy();
    // Второе «да» уже решённому заказу не нужно.
    expect(screen.queryByTestId("hold-yes-7")).toBeNull();
  });

  it("отклонить спрашивает: «нет» ничего не меняет, «да» отменяет заказ", async () => {
    api.getCompanyOrders.mockResolvedValue({ data: [held(7)], total: 1 });
    home();
    fireEvent.click(await screen.findByTestId("hold-no-7"));
    expect(answer(alert, false)).toBe("Отклонить заказ?");
    await settle();
    expect(api.setOrderStatus).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("hold-no-7"));
    answer(alert, true);
    await waitFor(() => expect(api.setOrderStatus).toHaveBeenCalledWith(7, "cancelled"));
  });

  it("ответ не ушёл — заказ остаётся с кнопками", async () => {
    api.getCompanyOrders.mockResolvedValue({ data: [held(7)], total: 1 });
    api.setOrderStatus.mockRejectedValue(OFF);
    home();
    fireEvent.click(await screen.findByTestId("hold-yes-7"));
    await waitFor(() => expect(api.setOrderStatus).toHaveBeenCalled());
    await settle();
    expect(screen.getByTestId("hold-yes-7")).toBeTruthy();
    expect(screen.queryByText("Подтверждён")).toBeNull();
  });

  it("не поместившиеся, возвраты, расчёты, сроки и остатки — строками, каждая ведёт к делу", async () => {
    api.getCompanyOrders.mockResolvedValue({ data: [held(1), held(2), held(3)], total: 8 });
    api.getReturns.mockResolvedValue({ data: [], total: 2 });
    api.getOrderCounts.mockResolvedValue({ ...CALM.getOrderCounts, awaitingMoneyCount: 4 });
    api.getExpirySummary.mockResolvedValue({ riskCount: 5, riskSale: 7_000_000, expiredCount: 1, expiredSale: 1_000_000 });
    api.getSmartAlerts.mockResolvedValue([{ type: "low_stock", severity: "warning", title: "Мало на складе: Чай", message: "9 шт" }, { type: "high_debt", severity: "danger", title: "Долг: Навруз", message: "" }]);
    home();
    fireEvent.click(await screen.findByTestId("decide-rest"));
    expect(screen.getByText("Ещё 5 заказов ждут решения")).toBeTruthy();
    expect(useOrderView.getState().view).toBe("hold");
    fireEvent.click(await screen.findByTestId("decide-money"));
    expect(useOrderView.getState().view).toBe("money");
    expect(mockRouter.navigate).toHaveBeenLastCalledWith("/(tabs)/orders");
    fireEvent.click(await screen.findByTestId("decide-returns"));
    expect(mockRouter.push).toHaveBeenLastCalledWith("/returns");
    expect((await screen.findByTestId("decide-expiry")).textContent).toContain("уже просрочено: 1");
    // Долг — не нехватка товара: в эту строку он не попадает.
    expect((await screen.findByTestId("decide-low")).textContent).toBe("Заканчивается товарЧай");
  });

  it("товары одной подсказкой: первые по именам и сколько ещё", async () => {
    api.getSmartAlerts.mockResolvedValue([{ type: "low_stock", severity: "warning", title: "Низкий остаток: 14 товаров", message: "Чай, Масло и ещё 12", count: 14, names: ["Чай", "Масло"] }]);
    home();
    expect((await screen.findByTestId("decide-low")).textContent).toBe("Заканчивается товарЧай, Масло и ещё 12");
  });

  it("один товар одной подсказкой — имя, а не остаток с порогом", async () => {
    api.getSmartAlerts.mockResolvedValue([{ type: "low_stock", severity: "warning", title: "Низкий остаток: Чай", message: "Осталось 9.0 (порог: 20)", count: 1, names: ["Чай"] }]);
    home();
    expect((await screen.findByTestId("decide-low")).textContent).toBe("Заканчивается товарЧай");
  });

  it("всё разобрано — не догадка: при сбое возвратов так не пишем", async () => {
    const calm = home();
    expect(await screen.findByText("Всё разобрано")).toBeTruthy();
    calm.unmount();
    api.getReturns.mockRejectedValue(OFF);
    home();
    expect(await screen.findByText("Заказов на решение нет")).toBeTruthy();
    expect(screen.queryByText("Всё разобрано")).toBeNull();
  });
});

describe("день фирмы", () => {
  it("вчерашнее уже перекрыто — на сколько; до этого — без пугающего минуса", async () => {
    api.getDashboardKpis.mockResolvedValue(kpis({ todayRevenue: 1_200_000, yesterdayRevenue: 1_000_000, todayOrders: 3, deliveredToday: 2, deliveryPending: 5 }));
    const first = home();
    expect((await screen.findByTestId("company-above")).textContent).toBe("20%");
    expect(flat(first.container)).toContain("Доставлено2из7");
    first.unmount();
    api.getDashboardKpis.mockResolvedValue(kpis({ todayRevenue: 400_000, yesterdayRevenue: 1_000_000 }));
    const second = home();
    await waitFor(() => expect(flat(second.container)).toContain("400000сум"));
    expect(screen.queryByTestId("company-above")).toBeNull();
  });

  it("вчера продаж не было — так и сказано, без процента", async () => {
    api.getDashboardKpis.mockResolvedValue(kpis({ todayRevenue: 500_000 }));
    home();
    expect(await screen.findByText("вчера продаж не было")).toBeTruthy();
    expect(screen.queryByTestId("company-above")).toBeNull();
  });

  it("нет связи — прочерк, а не «0 сум»", async () => {
    api.getDashboardKpis.mockRejectedValue(OFF);
    const { container } = home();
    expect(await screen.findByText("Нет связи — потяните вниз, чтобы обновить")).toBeTruthy();
    expect(flat(container)).not.toContain("Выручкасегодня0");
  });
});

describe("план месяца", () => {
  const line = (over: object) => ({ fact: 0, plan: null, forecast: 0, forecastPct: null, needPerDay: null, tone: "none", ...over });
  it("названы те, кто не дотягивает; строка ведёт к человеку", async () => {
    api.getPlanForecast.mockResolvedValue({ ...CALM.getPlanForecast, company: line({ fact: 531e6, plan: 700e6, forecast: 683e6, forecastPct: 98, tone: "yellow" }), agents: [
      { ...line({ fact: 74e6, plan: 150e6, forecast: 95e6, forecastPct: 63, needPerDay: 12.7e6, tone: "red" }), userId: 9, name: "Шахзод", planStart: null },
      { ...line({ fact: 161e6, plan: 150e6, forecast: 207e6, forecastPct: 138, tone: "green" }), userId: 8, name: "Мадина", planStart: null },
    ] });
    home();
    const card = await screen.findByTestId("plan-forecast");
    expect(flat(card)).toContain("531из700млн");
    expect(flat(card)).toContain("нужно12,7млнвдень63%");
    expect(screen.queryByText("Мадина")).toBeNull();
    fireEvent.click(screen.getByText("Шахзод"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/team/[id]", params: { id: "9" } });
  });

  it("планов в фирме не ставят — карточки нет", async () => {
    home();
    await waitFor(() => expect(api.getPlanForecast).toHaveBeenCalled());
    await settle();
    expect(screen.queryByTestId("plan-forecast")).toBeNull();
  });
});

describe("оператор и супервайзер", () => {
  it("оператор решает по заказам и возвратам, но выручку и план не спрашивает: сервер откажет", async () => {
    api.getCompanyOrders.mockResolvedValue({ data: [held(7)], total: 1 });
    home("operator");
    expect(await screen.findByTestId("hold-yes-7")).toBeTruthy();
    await settle();
    for (const fn of ["getDashboardKpis", "getPlanForecast", "getDashboardTrends"]) expect(api[fn]).not.toHaveBeenCalled();
  });

  it("супервайзер решать не может — кнопок нет и заказы не запрошены", async () => {
    home("supervisor");
    await waitFor(() => expect(api.getDashboardKpis).toHaveBeenCalled());
    await settle();
    expect(screen.queryByText("Ждёт вашего решения")).toBeNull();
    for (const fn of ["getCompanyOrders", "getReturns"]) expect(api[fn]).not.toHaveBeenCalled();
  });
});
