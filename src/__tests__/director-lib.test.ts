/**
 * Счёт для экранов директора: день команды, зарплаты, месяцы, отборы заказов.
 *
 * Нарочные поломки: считать обрезанный список визитов — падает «сто визитов»;
 * «осталось = начислено − выдано» по всем разом — падает «лишнее одному»;
 * сумма последнего загруженного дня — падает «день загружен не весь».
 */
import type { AgentLocation, Employee, OrderCounts, Plan, PlanForecast, SalaryRow, TeamPayout } from "../api";
import { askFor, countOf, wholeDays } from "../lib/company-orders";
import { lagging, noPlans, planShare } from "../lib/forecast";
import { dayMonth } from "../lib/dates";
import { holdReasonShort } from "../lib/hold-reason";
import { minus } from "../lib/minus";
import { monthSpan, monthTitle, spanWords } from "../lib/months";
import { rowsByDay } from "../lib/order-days";
import { salaryLines, salaryTotals } from "../lib/salaries";
import { dayTotals, seenOf, teamToday } from "../lib/team";

const plain = (s: string) => s.replace(/\u00a0/g, " ");
const NOW = Date.parse("2026-12-24T10:00:00Z");
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const person = (id: number, name: string, over: Partial<Employee> = {}) => ({ id, name, role: "agent", status: "active", phone: null, avatar: null, ...over }) as Employee;
const point = (agentId: number, over: Partial<AgentLocation>) => ({ id: agentId, agentId, lat: "1", lng: "1", createdAt: ago(1), ...over }) as AgentLocation;
const visit = (id: number, agentId: number, status: Plan["status"]) => ({ id, agentId, status, planDate: "2026-12-24" }) as Plan;

describe("день команды", () => {
  const people = [person(1, "Борис"), person(2, "Анна"), person(3, "Вера"), person(4, "Ушёл", { status: "inactive" }), person(5, "Курьер", { role: "courier" })];

  it("только работающие агенты; кто больше продал — выше, остальные по алфавиту", () => {
    const team = teamToday({ people, days: [{ agentId: 3, orderCount: 2, totalValue: "500" }] as never, plans: [], points: [], now: NOW });
    expect(team.map(a => a.name)).toEqual(["Вера", "Анна", "Борис"]);
    expect(team[0]).toMatchObject({ orders: 2, sum: 500 });
    expect(team[1].orders).toBe(0);
  });

  it("заказы не загрузились — неизвестно, а не «заказов нет»", () => {
    expect(teamToday({ people, days: undefined, plans: [], points: [], now: NOW }).every(a => a.orders === null)).toBe(true);
  });

  it("сто визитов — ответ сервера обрезан: счёта не показываем", () => {
    const some = [visit(1, 1, "visited"), visit(2, 1, "planned"), visit(3, 1, "skipped")];
    expect(teamToday({ people, days: [], plans: some, points: [], now: NOW }).find(a => a.id === 1)?.visits).toEqual({ done: 1, all: 3 });
    const cut = Array.from({ length: 100 }, (_, i) => visit(i, 1, "planned"));
    expect(teamToday({ people, days: [], plans: cut, points: [], now: NOW }).find(a => a.id === 1)?.visits).toBeNull();
  });

  it("на связи — по времени самой точки, а не по времени её доставки", () => {
    // Телефон был без сети час и прислал точку только что.
    expect(seenOf(point(1, { createdAt: ago(0), at: ago(60) }), NOW)?.online).toBe(false);
    expect(seenOf(point(1, { at: ago(9) }), NOW)?.online).toBe(true);
    expect(seenOf(undefined, NOW)).toBeNull();
  });

  it("итог дня складывает только известное", () => {
    const team = teamToday({ people, days: [{ agentId: 1, orderCount: 3, totalValue: "10" }] as never, plans: [visit(1, 1, "visited"), visit(2, 2, "planned")], points: [point(1, {})], now: NOW });
    expect(dayTotals(team)).toEqual({ online: 1, done: 1, all: 2, orders: 3, sum: 10 });
  });
});

describe("зарплаты", () => {
  const row = (agentId: number, totalSalary: number) => ({ agentId, agentName: "Р" + agentId, role: "agent", totalSalary }) as SalaryRow;
  const paid = (userId: number, amount: string) => ({ userId, amount }) as TeamPayout;
  const rows = [row(1, 1000), row(2, 2000), row(3, 500)];

  it("лишнее одному не гасит долг другому", () => {
    const sum = salaryTotals(rows, [paid(1, "1500.00"), paid(2, "500")]);
    expect(sum).toEqual({ earned: 3500, given: 2000, left: 2000 });
  });

  it("сверху — кому должны больше; выдано частями складывается", () => {
    const lines = salaryLines(rows, [paid(2, "300"), paid(2, "200"), paid(1, "1500")]);
    expect(lines.map(l => [l.id, l.left])).toEqual([[2, 1500], [3, 500], [1, -500]]);
  });

  it("выдачи не загрузились — неизвестно, а не «не выдавали»", () => {
    expect(salaryLines(rows, undefined).every(l => l.given === null)).toBe(true);
    expect(salaryTotals(rows, undefined).given).toBeNull();
  });
});

describe("месяцы", () => {
  const at = new Date(2026, 0, 15);
  it("этот месяц — по сегодня, прошлые — целиком; год назван, только когда он другой", () => {
    expect(monthSpan(0, at)).toEqual({ from: "2026-01-01", to: "2026-01-15" });
    expect(monthSpan(1, at)).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(monthTitle(0, "ru", at)).toBe("январь");
    expect(monthTitle(1, "ru", at)).toBe("декабрь 2025");
  });
  it("с каким сроком сравнили — словами", () => {
    expect(spanWords({ from: "2026-11-07", to: "2026-11-30" }, "ru")).toBe("7–30 ноября");
    expect(spanWords({ from: "2026-11-24", to: "2026-12-03" }, "ru")).toBe("24 ноября — 3 декабря");
    // Первого числа сравнивают один день с одним: «31–31 декабря было 413 тыс» — опечатка на глаз.
    expect(spanWords({ from: "2026-12-31", to: "2026-12-31" }, "ru")).toBe("31 декабря");
    expect(spanWords({ from: "2026-12-31", to: "2026-12-31" }, "uz")).toBe(dayMonth(new Date(2026, 11, 31), "uz"));
  });
});

describe("заказы фирмы", () => {
  const counts = { pendingCount: "3", newCount: 0, processingCount: 4, shippedCount: 5, awaitingMoneyCount: 6 } as unknown as OrderCounts;
  it("число — только там, где оно зовёт к делу", () => {
    expect((["hold", "new", "work", "way", "money"] as const).map(v => countOf(v, counts))).toEqual([3, 0, 4, 5, 6]);
    expect([countOf("done", counts), countOf("all", counts), countOf("hold", undefined)]).toEqual([undefined, undefined, undefined]);
    expect(askFor("money")).toEqual({ awaitingMoney: true });
  });
  it("день загружен не весь — его сумму не называем", () => {
    const rows = rowsByDay([{ id: 1, status: "new", total: "1", createdAt: "2026-12-24T08:00:00" }, { id: 2, status: "new", total: "1", createdAt: "2026-12-23T08:00:00" }] as never, "all");
    expect(wholeDays(rows, false).size).toBe(2);
    expect([...wholeDays(rows, true)]).toEqual([rows[0].key]);
  });
});

describe("план месяца", () => {
  const line = (tone: string, plan: number | null = 100) => ({ fact: 40, plan, forecast: 0, forecastPct: 0, needPerDay: null, tone });
  const forecast = (tones: string[], plan: number | null = 100) => ({ company: line("green", plan), agents: tones.map((tone, i) => ({ ...line(tone, plan), userId: i, name: "", planStart: null })) }) as unknown as PlanForecast;
  it("на главной — только кто не дотягивает и не больше трёх", () => {
    expect(lagging(forecast(["red", "yellow", "red", "red", "green", "early"])).map(a => a.userId)).toEqual([0, 1, 2]);
    expect(lagging(forecast(["green", "early"]))).toEqual([]);
  });
  it("плана нет ни у кого — карточки нет; доля без плана — не ноль", () => {
    expect(noPlans(forecast(["none"], null))).toBe(true);
    expect(planShare(line("none", null) as never)).toBeNull();
  });
});

describe("слова", () => {
  const reason = "Просроченный долг: 1 450 000 сум, самый старый — 31 дн.; Скидка 11% выше порога 10% для полевых сотрудников";
  it("причина удержания — коротко и по строкам; незнакомая остаётся как есть", () => {
    expect(plain(holdReasonShort(reason, "ru"))).toBe("Просрочен долг 1 450 000 сум, 31 дн.\nСкидка 11% при пороге 10%");
    expect(plain(holdReasonShort(reason, "uz"))).toBe("Muddati o'tgan qarz 1 450 000 сум, 31 kun\nChegirma 11%, chegara 10%");
    expect(holdReasonShort("Другая причина", "uz")).toBe("Другая причина");
    expect(holdReasonShort(null, "ru")).toBe("");
  });
  it("вычет — с настоящим минусом; ноль — без него", () => {
    expect(plain(minus(84000))).toMatch(/^−84 000/);
    expect(plain(minus(-84000))).toMatch(/^−84 000/);
    expect(minus(0)).toMatch(/^0/);
  });
});
