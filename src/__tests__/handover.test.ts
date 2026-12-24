/**
 * Сдача заказа в числах (lib/handover) и рейс строками (lib/route-rows).
 * Экраны — deliver-money и courier-route.
 */
import fs from "node:fs";
import path from "node:path";
import type { Delivery } from "../api";
import { agreedOnDebt, agreedWay, dueChoices, handoverInput, summaryOf, type Handover, type HandoverForm } from "../lib/handover";
import { RETURN_REASONS, returnReasonText } from "../lib/return-reason";
import type { Stop } from "../lib/route";
import { nearestFirst, routeRows } from "../lib/route-rows";

/** 10 кг по 100 и 4 по 50, скидка 10 %: 1200 − 120 = 1080. */
const ORDER: Handover = {
  id: 5, orderNumber: "ORD-5", shopName: "Альфа", total: "1080.00", subtotal: "1200.00", discount: "120.00", paidTotal: "0.00", graceDays: 14,
  items: [{ id: 71, productName: "Сыр", unit: "kg", quantity: "10.00", unitPrice: "100.00" }, { id: 72, productName: "Соль", unit: "pcs", quantity: "4.00", unitPrice: "50.00" }],
};
const form = (over: Partial<HandoverForm> = {}): HandoverForm => ({ taken: "all", given: null, sum: "", way: "cash", due: null, reason: null, returned: {}, notes: "", ...over });
const sum = (over: Partial<HandoverForm>, order: Partial<Handover> = {}) => summaryOf({ ...ORDER, ...order }, form(over));
const sent = (over: Partial<HandoverForm>, order: Partial<Handover> = {}) => JSON.parse(JSON.stringify(handoverInput({ ...ORDER, ...order }, form(over))));

describe("взять у двери", () => {
  it("вся сумма, а при предоплате — остаток", () => {
    expect(sum({ given: "full" })).toMatchObject({ owed: 1080, cash: 1080, debt: 0, problem: null });
    expect(sum({ given: "full" }, { paidTotal: "400.00" })).toMatchObject({ prepaid: 400, owed: 680, cash: 680, debt: 0 });
  });

  it("за оставленное — со скидкой заказа, как считает сервер", () => {
    expect(sum({ taken: "part", given: "full", returned: { 71: "5" } })).toMatchObject({ owed: 630, cash: 630 });
    expect(sum({ taken: "part", given: "none", returned: { 71: "2,5", 72: "4" } })).toMatchObject({ owed: 675, cash: 0, debt: 675 });
    // Предоплатой покрыто всё, что оставили: брать нечего.
    expect(sum({ taken: "part", returned: { 71: "9" } }, { paidTotal: "500.00" })).toMatchObject({ owed: 0, debt: 0, problem: null });
  });

  it("вернули всё — денег не берут, хоть сразу, хоть строка за строкой", () => {
    expect(sum({ taken: "none", given: "full" })).toMatchObject({ refused: true, owed: 0, cash: 0, debt: 0, problem: null });
    expect(sum({ taken: "part", given: "full", returned: { 71: "10", 72: "4" } })).toMatchObject({ refused: true, owed: 0, cash: 0, problem: null });
    expect(sum({ taken: "part", returned: { 71: "10", 72: "3" } })).toMatchObject({ refused: false, owed: 45 });
  });
});

describe("чего не хватает, чтобы закрыть", () => {
  it("за человека не решаем: сколько отдали и что вернули — сказать надо", () => {
    expect(sum({}).problem).toBe("Отметьте, сколько отдали");
    expect(sum({ given: "other" }).problem).toBe("Напишите, сколько отдали");
    expect(sum({ given: "other", sum: "0" }).problem).toBe("Напишите, сколько отдали");
    expect(sum({ taken: "part", given: "full" }).problem).toBe("Отметьте, что вернули");
    expect(sum({ taken: "part", given: "full", returned: { 71: "0" } }).problem).toBe("Отметьте, что вернули");
  });

  it("пустая сумма — ещё не ошибка: красным поле не горит", () => {
    expect(sum({ given: "other" }).sumProblem).toBeNull();
    expect(sum({ given: "other", sum: "пятьсот" })).toMatchObject({ sumProblem: expect.stringMatching(/«пятьсот» не читается/), cash: 0 });
  });

  it("сверх остатка — до 500 сум, как у сервера", () => {
    expect(sum({ given: "other", sum: "1580" }).problem).toBeNull();
    expect(sum({ given: "other", sum: "1581" }).problem).toMatch(/^Больше, чем осталось взять: 1\s080$/);
    expect(sum({ given: "other", sum: "1180.01" }, { paidTotal: "400.00" }).problem).toMatch(/680/);
  });

  it("оплаченный и нулевой заказ о деньгах не спрашивают", () => {
    expect(sum({}, { paidTotal: "1080.00" }).problem).toBeNull();
    expect(sum({}, { total: "0.00" }).problem).toBeNull();
  });
});

describe("что уходит на сервер", () => {
  it("оплатили всё", () => {
    expect(sent({ given: "full", way: "card" })).toEqual({ orderId: 5, result: "paid", paidAmount: "1080", paymentMethod: "card" });
    expect(sent({}, { paidTotal: "1080.00" })).toEqual({ orderId: 5, result: "paid", paidAmount: "0", paymentMethod: "cash" });
    // Набрали ровно столько, сколько надо, — это «оплатили», а не «частично».
    expect(sent({ given: "other", sum: "1 080" })).toMatchObject({ result: "paid", paidAmount: "1080" });
  });

  it("часть и ничего — с днём, до которого обещали остаток", () => {
    expect(sent({ given: "other", sum: "300,5", due: "2026-12-31" })).toEqual({ orderId: 5, result: "partial_paid", paidAmount: "300.50", paymentMethod: "cash", debtDueDate: "2026-12-31" });
    expect(sent({ given: "none", due: "2026-12-31", notes: "  Отдаст Дилноза " })).toEqual({ orderId: 5, result: "partial_paid", paidAmount: "0", paymentMethod: "cash", debtDueDate: "2026-12-31", notes: "Отдаст Дилноза" });
  });

  it("долга не осталось — и срок, выбранный раньше, не уходит", () => {
    expect(sent({ given: "full", due: "2026-12-31" }).debtDueDate).toBeUndefined();
  });

  it("вернули часть — строками, вместе с деньгами и причиной", () => {
    expect(sent({ taken: "part", given: "other", sum: "200", returned: { 71: "5", 72: "" }, reason: "damaged", due: "2026-12-27" })).toEqual({
      orderId: 5, result: "partial_returned", returnedItems: [{ itemId: 71, returnedQty: 5 }], returnReason: "damaged", paidAmount: "200", paymentMethod: "cash", debtDueDate: "2026-12-27",
    });
  });

  it("вернули всё — ни денег, ни срока: с ними сервер возврат не примет", () => {
    const refused = { orderId: 5, result: "returned", returnReason: "changed_mind" };
    expect(sent({ taken: "none", given: "full", due: "2026-12-27", reason: "changed_mind" })).toEqual(refused);
    expect(sent({ taken: "part", given: "none", due: "2026-12-27", returned: { 71: "10", 72: "4" }, reason: "changed_mind" })).toEqual(refused);
  });

  it("передумали возвращать — причина и строки возврата не уходят", () => {
    expect(sent({ taken: "all", given: "full", reason: "damaged", returned: { 71: "5" } })).toEqual({ orderId: 5, result: "paid", paidAmount: "1080", paymentMethod: "cash" });
  });
});

it("о чём договорились, когда оформляли заказ", () => {
  expect(["cash", "card", "transfer", "debt", null, "чек"].map(paymentMethod => agreedWay({ paymentMethod }))).toEqual(["cash", "card", "transfer", "cash", "cash", "cash"]);
  expect(["debt", "cash", undefined].map(paymentMethod => agreedOnDebt({ paymentMethod }))).toEqual([true, false, false]);
});

describe("до какого дня можно обещать", () => {
  const days = (grace?: number) => dueChoices(grace, "2026-12-24", "ru").map(d => d.date);
  it("каждый день в пределах отсрочки магазина и ни днём дальше", () => {
    expect(days(3)).toEqual(["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(days(0)).toEqual(["2026-12-24"]);
    expect(days(14)).toHaveLength(15);
    expect(days(14).at(-1)).toBe("2027-01-07");
  });
  it("дольше двух недель — по неделям и последний разрешённый", () => {
    expect(days(30).slice(15)).toEqual(["2027-01-14", "2027-01-21", "2027-01-23"]);
    expect(days(21).slice(15)).toEqual(["2027-01-14"]);
    expect(days(15).slice(15)).toEqual(["2027-01-08"]);
  });
  it("прежний сервер об отсрочке молчит — две недели", () => { expect(days()).toEqual(days(14)); });
  it("подписи — как говорят: сегодня, завтра, день недели", () => {
    expect(dueChoices(21, "2026-12-24", "ru").map(d => d.label)).toEqual(expect.arrayContaining(["Сегодня", "Завтра", "Сб 26", "14.01"]));
    expect(dueChoices(2, "2026-12-24", "uz").map(d => d.label)).toEqual(["Bugun", "Ertaga", "Sh 26"]);
  });
});

it("причина возврата — словами на обоих языках; своими словами — как написали", () => {
  for (const code of RETURN_REASONS) for (const lang of ["ru", "uz"] as const) expect(returnReasonText(code, lang)).not.toBe(code);
  expect(returnReasonText("damaged", "ru")).toBe("Товар испорчен");
  expect(returnReasonText("Мятая коробка", "uz")).toBe("Мятая коробка");
});

describe("рейс строками", () => {
  const stop = (id: number, at?: [number, number]) => ({ id, orderNumber: `ORD-${id}`, shopGpsLat: at ? String(at[0]) : null, shopGpsLng: at ? String(at[1]) : null }) as Delivery;
  const marked = { order: stop(9), mark: {} } as Stop;
  const route = { marked: [marked], onWay: [stop(1), stop(2)], toTake: [stop(3), stop(4)] };
  const shape = (rows: ReturnType<typeof routeRows>) => rows.map(r => (r.type === "head" ? `${r.part}:${r.count}` : r.type === "marked" ? `m${r.stop.order.id}` : `${r.n}=${r.order.id}${r.open ? "*" : ""}`));

  it("отмеченные первыми, счёт — сквозной, развёрнута следующая точка", () => {
    expect(shape(routeRows(route, null))).toEqual(["marked:1", "m9", "way:2", "1=1*", "2=2", "take:2", "3=3", "4=4"]);
    expect(shape(routeRows({ marked: [], onWay: [], toTake: [stop(3)] }, null))).toEqual(["take:1", "1=3*"]);
    expect(routeRows({ marked: [], onWay: [], toTake: [] }, null)).toEqual([]);
  });

  it("выбранная точка раскрыта одна; уехала из рейса — снова следующая", () => {
    expect(shape(routeRows(route, 4)).filter(r => r.endsWith("*"))).toEqual(["4=4*"]);
    expect(shape(routeRows(route, 77)).filter(r => r.endsWith("*"))).toEqual(["1=1*"]);
  });

  it("«сначала ближайшие»: внутри своего раздела, без точки на карте — в конец", () => {
    const far = [stop(1), stop(2, [41.5, 60.6]), stop(3, [41.31, 69.28])];
    const near = nearestFirst(far, { latitude: 41.31, longitude: 69.27 });
    expect(near).toEqual([3, 2]);
    expect(shape(routeRows({ marked: [], onWay: far, toTake: [stop(4)] }, null, near))).toEqual(["way:3", "1=3*", "2=2", "3=1", "take:1", "4=4"]);
  });
});

it("на сдачу заказа ведёт хотя бы один переход: экран стоял готовым, а открыть его было нельзя", () => {
  const read = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? (e.name === "__tests__" ? [] : read(full)) : /\.tsx?$/.test(e.name) ? [fs.readFileSync(full, "utf8")] : [];
  });
  expect(["app", "src"].flatMap(d => read(path.resolve(process.cwd(), d))).filter(src => /router\.(push|navigate|replace)\([^;]*\/order\/deliver/.test(src)).length).toBeGreaterThan(0);
});
