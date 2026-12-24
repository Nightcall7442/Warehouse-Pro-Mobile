/**
 * Корзина каталога: строки копятся, заказ оформляется один раз.
 *
 * Значок корзины на карточке выглядел как «положить в корзину», а на деле
 * сразу создавал заказ на ОДИН товар: магазин → способ оплаты → «Подтвердить».
 * Пять позиций — пять заказов на один магазин: в офисе пять накладных,
 * курьеру пять строк, долг раздроблен. Теперь корзина копит строки, внизу
 * каталога — «В заказе: N товаров · сумма → Оформить», а дальше — обычный
 * экран заказа со своей очередью офлайна и сбросом остатков.
 */
import { readFileSync } from "node:fs";
import { useCartStore, myCartLines } from "../store/cart";
import { useAuthStore } from "../store/auth";
import { cartSummary } from "../lib/cart";

const p = (id: number, price = "1000") => ({ id, name: `Товар ${id}`, unitPrice: price, available: "10", unit: "pcs" });

// Корзина — вошедшего: без него «+» ничего не кладёт (keep-own-work.test).
beforeEach(() => {
  useAuthStore.setState({ user: { id: 1, name: "Агент", role: "agent" } as never });
  useCartStore.setState({ carts: {} });
});

describe("корзина", () => {
  it("копит строки и количества; минус до нуля убирает строку", () => {
    const c = useCartStore.getState();
    c.add(p(1)); c.add(p(1)); c.add(p(2, "500"));
    expect(myCartLines().map(l => [l.productId, l.quantity])).toEqual([[1, "2"], [2, "1"]]);
    expect(cartSummary(myCartLines())).toEqual({ count: 2, total: 2500 });
    c.add(p(2), -1);
    expect(myCartLines().map(l => l.productId)).toEqual([1]);
    c.clear();
    expect(myCartLines()).toEqual([]);
  });
});

describe("каталог и экран заказа", () => {
  const catalog = readFileSync("app/(tabs)/catalog.tsx", "utf8");

  it("быстрого заказа на одну позицию больше нет: ни выбора магазина, ни оплаты, ни createOrder", () => {
    for (const gone of ["ShopPicker", "PaymentPicker", "createOrder", "pendingProduct"]) expect(catalog).not.toContain(gone);
  });

  it("карточка кладёт в корзину и показывает степпер; внизу плашка с итогом и «Оформить»", () => {
    expect(catalog).toContain("onAdd={() => handleAdd(item, 1)} onRemove={() => handleAdd(item, -1)}");
    expect(catalog).toContain("inCart={inCart.get(item.id) ?? 0}");
    // Плашка одна на каталог и сканер; её поведение — в catalog-screen.test.tsx.
    expect(catalog).toContain("<CartBar ");
    const bar = readFileSync("src/components/order/CartBar.tsx", "utf8");
    expect(bar).toContain("if (cart.count === 0) return null;");
    expect(bar).toContain('router.push({ pathname: "/order/new", params: { fromCart: "1" } })');
  });
});
