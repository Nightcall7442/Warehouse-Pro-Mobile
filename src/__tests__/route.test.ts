/**
 * Рейс курьера в числах (lib/route) и деньги, набранные руками (lib/order-money,
 * lib/delivery-validation, lib/due-date). Экраны — courier-route и deliver-money.
 */
import type { Delivery } from "../api";
import type { DeliveryAction, OfflineDeliveryAction } from "../store/offline";
import { cashProblem, validateDeliveryForm } from "../lib/delivery-validation";
import { readDueDate } from "../lib/due-date";
import { parseSum, sumText } from "../lib/order-money";
import { courierDay, dueOf, routeOf, withAccepted } from "../lib/route";

const ME = 7;
const stop = (id: number, deliveryStatus = "assigned") => ({ id, orderNumber: `ORD-${id}`, deliveryStatus, total: "1000.00" }) as Delivery;
const mark = (orderId: number, type: DeliveryAction["type"], over: Partial<OfflineDeliveryAction> = {}): OfflineDeliveryAction => ({
  id: `${type}-${orderId}`, action: (type === "completeDelivery" ? { type, input: { orderId, result: "paid" } } : { type, orderId }) as DeliveryAction,
  createdAt: "2026-12-24T05:00:00.000Z", synced: false, ownerId: ME, ...over,
});
const refused = { status: "failed", retryable: false } as const;
const ids = (list: { id: number }[]) => list.map(o => o.id);
const shape = (r: ReturnType<typeof routeOf>) => ({ marked: r.marked.map(s => s.order.id), onWay: ids(r.onWay), toTake: ids(r.toTake) });

describe("отметки на телефоне", () => {
  const LIST = [stop(1), stop(2), stop(3, "out_for_delivery"), stop(4, "out_for_delivery")];

  it("«выехал» — середина работы: заказ в пути и с кнопками; остальное ждёт отправки", () => {
    const route = routeOf(LIST, [mark(1, "markOutForDelivery"), mark(3, "markDelivered"), mark(4, "markFailed")], ME);
    expect(shape(route)).toEqual({ marked: [3, 4], onWay: [1], toTake: [2] });
    expect(route.onWay[0].deliveryStatus).toBe("out_for_delivery");
  });

  it("отказ по «выехал» — к отмеченным: там причина и кнопки", () => {
    expect(shape(routeOf(LIST, [mark(1, "markOutForDelivery", refused)], ME))).toEqual({ marked: [1], onWay: [3, 4], toTake: [2] });
  });

  it("чужая отметка и уже принятая — не о нём", () => {
    expect(shape(routeOf(LIST, [mark(3, "markDelivered", { ownerId: 8 }), mark(4, "markDelivered", { synced: true })], ME))).toEqual({ marked: [], onWay: [3, 4], toTake: [1, 2] });
  });
});

describe("принятое сервером, пока список прежний", () => {
  const LIST = [stop(1), stop(2, "out_for_delivery")];
  const sent = (orderId: number, type: DeliveryAction["type"], sentAt: number, over = {}) => mark(orderId, type, { synced: true, sentAt, ...over });

  it("довезённое уходит, выехавшее — в пути", () => {
    const list = withAccepted(LIST, 1000, [sent(1, "markOutForDelivery", 2000), sent(2, "markDelivered", 2000)], ME);
    expect(list.map(o => [o.id, o.deliveryStatus])).toEqual([[1, "out_for_delivery"]]);
  });

  it("список загружен позже отметки — верим ему: заказ вернули тому же курьеру", () => {
    expect(withAccepted(LIST, 3000, [sent(2, "markFailed", 2000)], ME)).toBe(LIST);
  });

  it("чужая отметка список не трогает", () => {
    expect(withAccepted(LIST, 1000, [sent(2, "markDelivered", 2000, { ownerId: 8 })], ME)).toBe(LIST);
  });
});

describe("день курьера", () => {
  const today = (at: string) => at.startsWith("2026-12-24");
  const day = (marks: OfflineDeliveryAction[], known = 5) => {
    const d = courierDay(routeOf([stop(1), stop(2), stop(3, "out_for_delivery")], marks, ME), known, today);
    return { left: d.left.map(l => [l.order.id, l.refused]), delivered: d.delivered, total: d.total };
  };

  it("сперва те, что в пути, потом — взять", () => {
    expect(day([])).toEqual({ left: [[3, false], [1, false], [2, false]], delivered: 5, total: 8 });
  });

  it("отданное без связи уже довезено: день не становится короче", () => {
    expect(day([mark(3, "markDelivered"), mark(1, "completeDelivery")])).toEqual({ left: [[2, false]], delivered: 7, total: 8 });
  });

  it("недовоз и полный возврат — не доставка", () => {
    const back = { action: { type: "completeDelivery", input: { orderId: 1, result: "returned" } } as DeliveryAction };
    expect(day([mark(3, "markFailed"), mark(1, "completeDelivery", back)])).toMatchObject({ delivered: 5, total: 6 });
  });

  it("отметка, пролежавшая со вчера, — вчерашняя", () => {
    expect(day([mark(3, "markDelivered", { createdAt: "2026-12-23T18:00:00.000Z" })]).delivered).toBe(5);
  });

  it("отказ сервера — снова работа, и первой в списке", () => {
    expect(day([mark(2, "markDelivered", refused)])).toEqual({ left: [[2, true], [3, false], [1, false]], delivered: 5, total: 8 });
  });
});

describe("сумма, набранная руками", () => {
  it.each([
    ["1.500.000", 1_500_000], ["1,500,000", 1_500_000], ["150.000", 150_000], ["1 500 000", 1_500_000], ["1\u00a0500\u202f000", 1_500_000],
    ["5000,50", 5000.5], ["5000.5", 5000.5], ["1.500,25", 1500.25], ["0", 0],
  ])("«%s» — %d", (raw, sum) => { expect(parseSum(raw)).toBe(sum); });

  it("пусто — ответа нет; буквы и минус — не сумма", () => {
    expect(parseSum("  ")).toBeNull();
    expect(parseSum(undefined)).toBeNull();
    for (const raw of ["сто", "-5", "1..2", "12а"]) expect(parseSum(raw)).toBeNaN();
  });

  it("на сервер — не больше двух знаков", () => {
    expect([sumText(150_000), sumText(150.5), sumText(0.1 + 0.2)]).toEqual(["150000", "150.50", "0.30"]);
  });

  it("взять — остаток, а не вся сумма", () => {
    expect(dueOf({ total: "1000.00", paidTotal: "400.00" })).toBe(600);
    expect(dueOf({ total: "1000.00", paidTotal: "1200.00" })).toBe(0);
    expect(dueOf({ total: "1000.00" })).toBe(1000);
  });
});

describe("что не так с наличными", () => {
  it("пусто и ноль — денег не взяли: это ответ", () => {
    for (const raw of ["", "0", " "]) expect(cashProblem(raw, 1000)).toBeNull();
  });
  it("сверх остатка — до 500 сум, как у сервера", () => {
    expect(cashProblem("1500", 1000)).toBeNull();
    expect(cashProblem("1501", 1000)).toMatch(/больше, чем осталось взять/);
    expect(cashProblem("100", 0)).toMatch(/уже оплачен/);
  });
});

describe("частичная оплата и возврат", () => {
  const form = { result: "partial_paid", paidAmount: "", orderTotal: 1000, dueTotal: 600, returnedItemsCount: 0 } as const;
  it("сумма разбирается с точками, нечитаемая — названа", () => {
    expect(validateDeliveryForm({ ...form, orderTotal: 2_000_000, dueTotal: 2_000_000, paidAmount: "1.500.000" })).toBeNull();
    expect(validateDeliveryForm({ ...form, paidAmount: "пятьсот" })).toMatch(/«пятьсот» не читается/);
    expect(validateDeliveryForm({ ...form })).toBe("Укажите сумму оплаты");
    expect(validateDeliveryForm({ ...form, paidAmount: "600" })).toMatch(/меньше остатка/);
  });
  it("при полной оплате поля нет — и мусор в нём не мешает", () => {
    expect(validateDeliveryForm({ ...form, result: "paid", paidAmount: "пятьсот" })).toBeNull();
  });
});

describe("срок доплаты", () => {
  const NOW = new Date(2026, 11, 24, 23, 30);
  const read = (raw: string, grace?: number) => readDueDate(raw, grace, NOW);

  it("пусто — срок не назвали; день в пределах отсрочки принят", () => {
    expect(read(" ")).toEqual({ due: null, problem: null });
    expect(read("24.12.2026", 14)).toEqual({ due: "2026-12-24", problem: null });
    expect(read("07.01.2027", 14)).toEqual({ due: "2027-01-07", problem: null });
  });
  it("прошедший, дальше отсрочки и неразборчивый — с объяснением", () => {
    expect(read("23.12.2026").problem).toBe("23.12.2026 уже прошло — укажите будущий день.");
    expect(read("08.01.2027", 14).problem).toBe("Срок — не позже 07.01.2027: отсрочка магазина 14 дней. Дольше может назначить офис.");
    expect(read("31.02.2027", 14).problem).toContain("например 31.12.2026");
  });
  it("сервер прежней версии об отсрочке молчит — решает он", () => {
    expect(read("01.06.2027")).toEqual({ due: "2027-06-01", problem: null });
  });
});
