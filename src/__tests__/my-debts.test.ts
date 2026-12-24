/**
 * Долги по магазинам — числами.
 *
 * Нарочные поломки: возраст по прошедшим часам, а не по календарю, — падает
 * «вчерашний вечерний»; взятое без связи не вычитать — «второй раз не просят»;
 * раскладывать сумму с новых заказов — «сначала старые».
 */
import type { MyDebt } from "../api";
import { debtDays, debtTotals, findDebts, shopsInDebt, spreadPayment } from "../lib/my-debts";

const TODAY = "2026-12-24";
const debt = (orderId: number, shopId: number, remaining: number, over: Partial<MyDebt> = {}): MyDebt => ({
  orderId, orderNumber: `ORD-${orderId}`, paymentMethod: "debt", status: "delivered", createdAt: "2026-12-20T06:00:00.000Z",
  shopId, shopName: `Магазин ${shopId}`, shopPhone: null, shopAddress: null, total: String(remaining), paid: "0.00", remaining: remaining.toFixed(2), ...over,
});

it("возраст — по календарю: вчерашний вечерний заказ висит день, сегодняшний — ноль", () => {
  expect(debtDays(new Date(2026, 11, 23, 23, 50).toISOString(), TODAY)).toBe(1);
  expect(debtDays(new Date(2026, 11, 24, 8).toISOString(), TODAY)).toBe(0);
  expect(debtDays(new Date(2026, 10, 24, 8).toISOString(), TODAY)).toBe(30);
  // Часы телефона отстают — долг не «минус один день».
  expect(debtDays(new Date(2026, 11, 25, 8).toISOString(), TODAY)).toBe(0);
});

describe("по магазинам", () => {
  const list = [debt(1, 7, 300_000, { createdAt: "2026-11-01T06:00:00.000Z" }), debt(2, 8, 100_000), debt(3, 7, 200_000)];

  it("заказы одного магазина — вместе, порядок — от самых старых", () => {
    const shops = shopsInDebt(list, [], TODAY);
    expect(shops.map(s => [s.shopId, s.remaining, s.days, s.orders.map(o => o.orderId)])).toEqual([[7, 500_000, 53, [1, 3]], [8, 100_000, 4, [2]]]);
    expect(debtTotals(shops)).toEqual({ remaining: 600_000, inHand: 0, shops: 2, days: 53 });
  });

  it("взятое, но ещё не ушедшее с телефона, второй раз не просят", () => {
    const shops = shopsInDebt(list, [{ order: { id: 1 }, amount: 300_000, method: "cash" }, { order: { id: 3 }, amount: 50_000, method: "card" }], TODAY);
    expect(shops[0]).toMatchObject({ shopId: 7, remaining: 150_000, inHand: 300_000, days: 4 });
    expect(shops[0].orders.map(o => [o.orderId, o.remaining, o.inHand])).toEqual([[1, 0, 300_000], [3, 150_000, 0]]);
  });

  it("где взято всё — в конце и в счёт магазинов не идёт", () => {
    const shops = shopsInDebt([debt(1, 7, 0, { inHand: "300000.00" }), debt(2, 8, 100_000)], [], TODAY);
    expect(shops.map(s => s.shopId)).toEqual([8, 7]);
    expect(debtTotals(shops)).toEqual({ remaining: 100_000, inHand: 300_000, shops: 1, days: 4 });
  });

  it("оплачено картой целиком — магазина в списке больше нет", () => {
    expect(shopsInDebt([debt(2, 8, 100_000)], [{ order: { id: 2 }, amount: 100_000, method: "card" }], TODAY)).toEqual([]);
  });

  it("прежний сервер не прислал возвраты и взятое — нули, а не «NaN»", () => {
    expect(shopsInDebt([debt(2, 8, 100_000)], [], TODAY)[0]).toMatchObject({ inHand: 0, orders: [{ returned: 0, inHand: 0 }] });
  });

  it("поиск — по магазину, адресу и номеру заказа", () => {
    const shops = shopsInDebt([debt(1, 7, 1, { shopAddress: "Аль-Хорезмий, 102" }), debt(22, 8, 1)], [], TODAY);
    expect(findDebts(shops, "магазин 8").map(s => s.shopId)).toEqual([8]);
    expect(findDebts(shops, " хорезм ").map(s => s.shopId)).toEqual([7]);
    expect(findDebts(shops, "ord-22").map(s => s.shopId)).toEqual([8]);
    expect(findDebts(shops, "")).toHaveLength(2);
  });
});

describe("одна сумма на несколько заказов", () => {
  const orders = shopsInDebt([debt(1, 7, 300_000), debt(2, 7, 200_000.5), debt(3, 7, 100_000)], [], TODAY)[0].orders;

  it("сначала старые; до кого не дошло — ноль", () => {
    expect([...spreadPayment(orders, 350_000)]).toEqual([[1, 300_000], [2, 50_000], [3, 0]]);
  });

  it("сложенное вместе — ровно отданная сумма, до копейки", () => {
    expect([...spreadPayment(orders, 600_000.5).values()]).toEqual([300_000, 200_000.5, 100_000]);
    expect([...spreadPayment(orders, 300_000.1).values()]).toEqual([300_000, 0.1, 0]);
  });
});
