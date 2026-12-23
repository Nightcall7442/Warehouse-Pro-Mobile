/**
 * День по частям и порядок объезда: что впереди, что отложено, что пройдено.
 *
 * На главной показывались первые пять визитов по списку — к обеду все уже
 * посещённые, и куда ехать дальше, экран не говорил. Номера считались от
 * положения в списке, и на двух экранах у одного визита были разные.
 *
 * Нарочные поломки: не сортировать пройденные по времени — падает «номера»;
 * выдавать магазин без точки в «ближайших» — падает «без точки»; мерить всё
 * от человека, а не от последней точки — падает «не водит туда-обратно».
 */
import type { Plan } from "../api";
import { dayLine, dayPlan, nearestOrder, planRows } from "../lib/day-plan";
import { routeLink, spotFrom, wayFrom } from "../lib/way";

const plan = (id: number, status: Plan["status"], visitedAt?: string): Plan => ({ id, planDate: "2026-12-24", status, shopId: id, shopName: `М${id}`, visitedAt }) as Plan;
const names = (stops: { plan: Plan; n: number }[]) => stops.map(s => `${s.n}:${s.plan.id}`);

describe("dayPlan", () => {
  const plans = [
    plan(1, "planned"), plan(2, "visited", "2026-12-24T07:30:00.000Z"), plan(3, "skipped"),
    plan(4, "planned"), plan(5, "visited", "2026-12-24T05:10:00.000Z"),
  ];

  it("номера: пройденные по времени, потом впереди, отложенные — в конце", () => {
    const day = dayPlan(plans);
    expect(names(day.passed)).toEqual(["1:5", "2:2"]);
    expect(names(day.ahead)).toEqual(["3:1", "4:4"]);
    expect(names(day.postponed)).toEqual(["5:3"]);
    expect(day.total).toBe(5);
    expect(dayLine(day).map(s => s.n)).toEqual([1, 2, 3, 4, 5]);
  });

  it("свой порядок касается только тех, кто впереди", () => {
    const day = dayPlan(plans, [4, 1]);
    expect(names(day.ahead)).toEqual(["3:4", "4:1"]);
    expect(names(day.passed)).toEqual(["1:5", "2:2"]);
  });

  it("кого нет в порядке — встаёт после, не теряется", () => {
    expect(names(dayPlan([...plans, plan(6, "planned")], [6]).ahead)).toEqual(["3:6", "4:1", "5:4"]);
  });
});

describe("planRows", () => {
  const day = dayPlan([plan(1, "planned"), plan(2, "planned"), plan(3, "visited", "2026-12-24T05:00:00.000Z"), plan(4, "visited", "2026-12-24T06:00:00.000Z")]);
  const opened = (picked: number | null) => planRows(day, picked).flatMap(r => (r.type === "visit" && r.open ? [r.stop.plan.id] : []));

  it("развёрнута одна точка: следующая, пока не выбрали другую", () => {
    expect(opened(null)).toEqual([1]);
    expect(opened(2)).toEqual([2]);
  });

  it("выбранную отметили — разворачивается следующая, а не пустота", () => {
    expect(opened(3)).toEqual([1]);
  });

  it("пройденные — свежими вперёд", () => {
    const rows = planRows(day, null).flatMap(r => (r.type === "visit" && r.part === "passed" ? [r.stop.plan.id] : []));
    expect(rows).toEqual([4, 3]);
  });

  it("пустых частей нет и ключи не повторяются", () => {
    const rows = planRows(day, null);
    expect(rows.filter(r => r.type === "head").map(r => r.part)).toEqual(["ahead", "passed"]);
    expect(new Set(rows.map(r => r.key)).size).toBe(rows.length);
  });
});

describe("порядок объезда", () => {
  const me = { latitude: 41, longitude: 69 };
  const at = (latitude: number, longitude = 69) => ({ latitude, longitude });

  it("не водит туда-обратно: от каждой точки — к ближайшей от неё", () => {
    // По расстоянию от человека вышло бы 41.02, 40.97, 41.05, 40.94 — через весь город.
    const points = [{ item: "север-2", at: at(41.05) }, { item: "юг-1", at: at(40.97) }, { item: "север-1", at: at(41.02) }, { item: "юг-2", at: at(40.94) }];
    expect(wayFrom(points, me)).toEqual(["север-1", "север-2", "юг-1", "юг-2"]);
  });

  it("магазин без точки на карте в «ближайшие» не попадает", () => {
    const day = dayPlan([plan(1, "planned"), plan(2, "planned"), plan(3, "planned")]);
    const spots: Record<number, ReturnType<typeof at> | null> = { 1: at(41.3), 2: null, 3: at(41.1) };
    expect(nearestOrder(day.ahead, me, p => spots[p.id])).toEqual([3, 1]);
  });

  it("пустые координаты и ноль-ноль — это не место", () => {
    expect(spotFrom(null, "69.2")).toBeNull();
    expect(spotFrom("", "")).toBeNull();
    expect(spotFrom("0", 0)).toBeNull();
    expect(spotFrom("41.55", "60.63")).toEqual({ latitude: 41.55, longitude: 60.63 });
  });

  it("ссылка ведёт от человека через все точки по порядку", () => {
    expect(routeLink([at(41.5, 60.6), at(41.6, 60.7)])).toBe("https://yandex.ru/maps/?rtext=~41.5,60.6~41.6,60.7&rtt=auto");
  });
});
