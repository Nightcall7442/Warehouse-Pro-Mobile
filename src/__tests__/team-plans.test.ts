/**
 * Планы команды: кто сколько прошёл, что можно менять и что ещё назначить.
 *
 * Нарочные поломки: сложить людей по имени — падает «двое Рустамов»; считать
 * отложенный визит прошедшего дня отложенным — падает «прошёл день»; отбирать
 * по району, когда есть территории, — падает «территории».
 */
import type { Plan, ShopSummary } from "../api";
import { assignRows, findShops, plannedShops, shopAreas } from "../lib/assign-shops";
import { canChange, freeOfDay, peopleOfDay, teamRows, visitDays, visitState } from "../lib/team-plans";

const DAY = "2026-12-24";
let id = 0;
const visit = (agentId: number, agentName: string, status: Plan["status"] = "planned", over: Partial<Plan> = {}): Plan => ({ id: ++id, planDate: DAY, status, agentId, agentName, shopId: id, shopName: `Магазин ${id}`, ...over });
const nameless = (n: number) => `Сотрудник ${n}`;

describe("день по людям", () => {
  it("двое Рустамов — двое, а не один", () => {
    const people = peopleOfDay([visit(5, "Рустам"), visit(6, "Рустам"), visit(5, "Рустам", "visited", { visitedAt: "2026-12-24T05:00:00.000Z" })], nameless);
    expect(people.map(p => [p.id, p.done, p.total])).toEqual([[5, 1, 2], [6, 0, 1]]);
  });

  it("счёт и последний визит: отложенный — не пройденный", () => {
    const [p] = peopleOfDay([
      visit(5, "Рустам", "visited", { visitedAt: "2026-12-24T06:30:00.000Z" }), visit(5, "Рустам", "visited", { visitedAt: "2026-12-24T05:00:00.000Z" }),
      visit(5, "Рустам", "skipped"), visit(5, "Рустам"),
    ], nameless);
    expect([p.total, p.done, p.postponed, p.lastAt]).toEqual([4, 2, 1, "2026-12-24T06:30:00.000Z"]);
  });

  it("имени нет — сотрудник не пропадает", () => {
    expect(peopleOfDay([visit(9, "", "planned", { agentName: undefined })], nameless)[0].name).toBe("Сотрудник 9");
  });

  it("без визитов — те, кого в плане дня нет", () => {
    const people = peopleOfDay([visit(5, "Рустам")], nameless);
    expect(freeOfDay(people, [{ id: 7, name: "Шахзод" }, { id: 5, name: "Рустам" }, { id: 6, name: "Дилфуза" }]).map(v => v.id)).toEqual([6, 7]);
  });

  it("визиты — под своим человеком; скругляется последняя строка карточки", () => {
    const people = peopleOfDay([visit(5, "Акбар"), visit(6, "Рустам"), visit(6, "Рустам")], nameless);
    const kinds = (open: number[]) => teamRows(people, [{ id: 9, name: "Зухра" }], new Set(open)).map(r => r.type + ("last" in r && r.last ? "!" : ""));
    expect(kinds([])).toEqual(["person", "person!", "head", "free!"]);
    expect(kinds([6])).toEqual(["person", "person", "visit", "visit!", "head", "free!"]);
  });
});

describe("что можно менять", () => {
  it("только назначенное и с сегодняшнего дня", () => {
    expect(canChange(visit(5, "Р"), DAY, DAY)).toBe(true);
    expect(canChange(visit(5, "Р"), "2026-12-25", DAY)).toBe(true);
    expect(canChange(visit(5, "Р"), "2026-12-23", DAY)).toBe(false);
    for (const status of ["visited", "skipped"] as const) expect(canChange(visit(5, "Р", status), DAY, DAY)).toBe(false);
  });

  it("прошёл день, а визит не закрыт — его не было", () => {
    const words = (status: Plan["status"]) => [visitState(visit(5, "Р", status), DAY, DAY), visitState(visit(5, "Р", status), "2026-12-23", DAY)];
    expect(words("visited")).toEqual(["visited", "visited"]);
    expect(words("skipped")).toEqual(["postponed", "missed"]);
    expect(words("planned")).toEqual(["ahead", "missed"]);
  });

  it("дни на выбор: две недели с сегодняшнего, а у далёкого — вокруг него", () => {
    const near = visitDays(DAY, "2026-12-30", "ru");
    expect([near.length, near[0], near[1].label, near.at(-1)?.date]).toEqual([14, { date: DAY, label: "Сегодня" }, "Завтра", "2027-01-06"]);
    const far = visitDays(DAY, "2027-01-15", "ru");
    expect(far.map(d => d.date)).toEqual(expect.arrayContaining(["2027-01-12", "2027-01-15", "2027-01-16"]));
    expect(far.find(d => d.date === "2027-01-15")?.label).toBe("15 января");
    // Ни одного прошедшего: и там, где окна сходятся.
    for (let n = 0; n < 40; n++) {
      const around = `2027-01-${String(1 + (n % 31)).padStart(2, "0")}`;
      const days = visitDays(DAY, around, "ru").map(d => d.date);
      expect([around, days.includes(around), days.every(d => d >= DAY)]).toEqual([around, true, true]);
    }
  });
});

describe("магазины для назначения", () => {
  const shop = (n: number, over: Partial<ShopSummary>): ShopSummary => ({ id: n, name: `Магазин ${n}`, ...over });
  it("по территориям, без территории — внизу", () => {
    const areas = shopAreas([shop(1, { city: "Ургенч" }), shop(2, { territoryName: "Шовот", city: "Ургенч" }), shop(3, { territoryName: "Марказ" }), shop(4, { territoryName: "Марказ", name: "Арзон" })]);
    expect(areas.map(a => [a.name, a.shops.map(s => s.id)])).toEqual([["Марказ", [4, 3]], ["Шовот", [2]], [null, [1]]]);
  });

  it("территорий не завели — по району, района нет — по городу", () => {
    expect(shopAreas([shop(1, { city: "Ургенч", district: "Центр" }), shop(2, { city: "Хива" })]).map(a => a.name)).toEqual(["Хива", "Центр"]);
  });

  it("поиск: территория — целиком, магазин или адрес — только он", () => {
    const areas = shopAreas([shop(1, { territoryName: "Марказ" }), shop(2, { territoryName: "Марказ", address: "Навоий кўчаси, 21" }), shop(3, { territoryName: "Шовот" })]);
    const found = (q: string) => findShops(areas, q).map(a => a.shops.map(s => s.id));
    expect(found("марк")).toEqual([[1, 2]]);
    expect(found(" НАВОИЙ ")).toEqual([[2]]);
    expect(found("нет такого")).toEqual([]);
    expect(assignRows(findShops(areas, "навоий"), "all").map(r => r.type)).toEqual(["area", "shop"]);
  });

  it("у кого магазин уже стоит в этот день — каждый один раз", () => {
    const planned = plannedShops([visit(5, "Рустам", "planned", { shopId: 1 }), visit(5, "Рустам", "visited", { shopId: 1 }), visit(6, "Дилфуза", "planned", { shopId: 1 })]);
    expect(planned.get(1)?.map(p => p.agentId)).toEqual([5, 6]);
    expect(plannedShops(undefined).size).toBe(0);
  });
});
