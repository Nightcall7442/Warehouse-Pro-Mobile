/**
 * «Нормы нет» и «норма не доехала» — разные вещи.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * Ошибка гасилась в самом запросе: `getMyQuota().catch(() => null)`. Дальше
 * null означал «нормы нет», и агент в поле читал «Норма на этот месяц не
 * назначена. Её ставит супервайзер» — хотя норма назначена и просто не
 * загрузилась. Он шёл выяснять к супервайзеру то, что чинится повтором.
 *
 * Ловушка при починке: когда нормы действительно нет, сервер отвечает пустотой
 * (`if (!target) return null` в sales-target-router). Раньше разбор ответа в
 * api.ts превращал эту пустоту в ошибку, и карточка отличала одно от другого
 * сравнением текста сообщения. Теперь пустота доезжает сюда как null — а
 * проверка нужна та же: обе ветки по-прежнему не видны по типам.
 */
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium" },
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../api", () => ({ getMyQuota: jest.fn() }));

import React from "react";
import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MonthlyPlanCard } from "../components/MonthlyPlanCard";
import { getMyQuota } from "../api";

const mockedQuota = getMyQuota as jest.MockedFunction<typeof getMyQuota>;

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MonthlyPlanCard />
    </QueryClientProvider>
  );
}

describe("MonthlyPlanCard", () => {
  beforeEach(() => mockedQuota.mockReset());

  it("сбой связи назван сбоем, а не отсутствующей нормой", async () => {
    mockedQuota.mockRejectedValue(new Error("Network Error"));
    renderCard();

    expect(await screen.findByText("Не удалось загрузить норму месяца")).toBeTruthy();
    expect(screen.queryByText("Норма на этот месяц не назначена")).toBeNull();
  });

  it("пустой ответ сервера остаётся «норма не назначена»", async () => {
    // Ровно то, что доезжает от сервера, когда норму не ставили.
    mockedQuota.mockResolvedValue(null);
    renderCard();

    expect(await screen.findByText("Норма на этот месяц не назначена")).toBeTruthy();
    expect(screen.queryByText("Не удалось загрузить норму месяца")).toBeNull();
  });

  const quota = (over: object = {}) => ({
    revenue: { target: 100_000_000, actual: 40_000_000, pct: 40 },
    orders: { target: 0, actual: 12, pct: 0 },
    visits: { target: 0, actual: 78, pct: 78 },
    month: "2026-12-01", daysTotal: 31, daysElapsed: 21, ...over,
  });

  it("в графах только то, по чему норма поставлена", async () => {
    mockedQuota.mockResolvedValue(quota());
    renderCard();
    expect(await screen.findByText("Выручка")).toBeTruthy();
    expect(screen.queryByText("Заказы")).toBeNull();
    expect(screen.queryByText("Визиты")).toBeNull();
    expect(screen.getByText("План месяца")).toBeTruthy();
    // Единица одна на двоих: «40 млн / 100 млн» на узком телефоне не помещалось.
    expect(screen.getByText("Выручка").parentElement?.nextElementSibling?.textContent).toBe("40 / 100\u00a0млн");
    // 60 млн за 10 дней — по 6 млн в день.
    expect(screen.getByText("Осталось 60 млн · по 6 млн в день")).toBeTruthy();
    expect(screen.getByText("Отстаёте")).toBeTruthy();
  });

  it("подпись графы ужимается, а не обрезается до «Buyurtm…»", async () => {
    mockedQuota.mockResolvedValue(quota({ orders: { target: 20, actual: 12, pct: 60 } }));
    renderCard();
    // Обычная строка занимает не больше своего места (100 %) и дальше ставит многоточие.
    expect((await screen.findByText("Заказы")).style.maxWidth).toBe("143%");
  });

  it("сервер назвал рабочие дни — видно, сколько их осталось и по сколько в день", async () => {
    mockedQuota.mockResolvedValue(quota({ workDays: { total: 26, passed: 21, left: 5 } }));
    renderCard();
    expect(await screen.findByText("Осталось 60 млн · по 12 млн в день · 5 рабочих дней")).toBeTruthy();
    expect(screen.getByLabelText("Выполнено 40%, к этому дню нужно 81%")).toBeTruthy();
  });

  it("рабочие дни кончились — «по столько в день» не говорим", async () => {
    mockedQuota.mockResolvedValue(quota({ workDays: { total: 26, passed: 26, left: 0 } }));
    renderCard();
    expect(await screen.findByText("Осталось 60 млн · рабочих дней больше нет")).toBeTruthy();
  });

  it("норма по выручке закрыта — 100 %, а не половина", async () => {
    mockedQuota.mockResolvedValue(quota({ revenue: { target: 100, actual: 130, pct: 100 } }));
    renderCard();
    expect(await screen.findByText("100%")).toBeTruthy();
    expect(screen.getByText("Выполнен")).toBeTruthy();
  });

  it("нормы по выручке нет — про «выполнен» и деньги ни слова", async () => {
    mockedQuota.mockResolvedValue(quota({ revenue: { target: 0, actual: 5_000_000, pct: 0 }, visits: { target: 90, actual: 45, pct: 45 } }));
    renderCard();
    expect(await screen.findByText("50%")).toBeTruthy();
    expect(screen.queryByText("Выполнен")).toBeNull();
    expect(screen.queryByText(/Осталось|Норма закрыта/)).toBeNull();
  });

  it("обновить не вышло, а норма уже была на экране — она и остаётся", async () => {
    mockedQuota.mockResolvedValueOnce(quota());
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><MonthlyPlanCard /></QueryClientProvider>);
    await screen.findByText("Отстаёте");
    mockedQuota.mockRejectedValue(new Error("Network Error"));
    await act(async () => { await client.refetchQueries({ queryKey: ["myQuota"] }); });
    expect(screen.getByText("Отстаёте")).toBeTruthy();
    expect(screen.queryByText("Не удалось загрузить норму месяца")).toBeNull();
  });
});
