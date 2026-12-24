/**
 * Корзина каталога переживает закрытие приложения.
 *
 * Телефон с малой памятью закрывает нас, стоит ответить на звонок: набранные
 * двадцать позиций лежали только в памяти и пропадали.
 */
jest.mock("../backgroundLocation", () => ({ stopBackgroundTracking: jest.fn(async () => {}) }));
import AsyncStorage from "@react-native-async-storage/async-storage";
import { sweepDrafts } from "../lib/user-draft";
import { useAuthStore } from "../store/auth";
import { myCartLines, restoreCart, useCartStore } from "../store/cart";

const goods = (id: number) => ({ id, name: `Товар ${id}`, unitPrice: "1000", available: "10", unit: "pcs" });
const enter = (id: number) => useAuthStore.setState({ user: { id, name: "Агент", role: "agent" } as never });
const amounts = () => myCartLines().map(l => [l.productId, l.quantity]);
const settle = () => new Promise(done => setTimeout(done, 0));
/** Приложение закрыли и открыли: память пуста, диск на месте. */
async function restart() {
  await settle();
  const kept = await AsyncStorage.getAllKeys().then(keys => AsyncStorage.multiGet(keys));
  useCartStore.setState({ carts: {} });
  await settle();
  for (const [k, v] of kept) if (v) await AsyncStorage.setItem(k, v);
}

beforeEach(async () => {
  enter(1);
  useCartStore.setState({ carts: {} });
  await settle();
  await AsyncStorage.clear();
});

it("набранное возвращается своему — с названием и ценой", async () => {
  useCartStore.getState().add(goods(1));
  useCartStore.getState().put(goods(2), 5);
  await restart();
  expect(amounts()).toEqual([]);
  await restoreCart(1);
  expect(amounts()).toEqual([[1, "1"], [2, "5"]]);
  expect(myCartLines()[1]).toMatchObject({ name: "Товар 2", unitPrice: 1000 });
});

it("сменщику чужая корзина не поднимается", async () => {
  useCartStore.getState().add(goods(1));
  await restart();
  enter(2);
  await restoreCart(2);
  expect(amounts()).toEqual([]);
});

it("оформленная или очищенная не возвращается", async () => {
  useCartStore.getState().add(goods(1));
  useCartStore.getState().clear();
  await restart();
  await restoreCart(1);
  expect(amounts()).toEqual([]);
});

it("вчерашнюю не поднимают: её товары попали бы в заказ другому магазину", async () => {
  useCartStore.getState().add(goods(1));
  await restart();
  const now = Date.now();
  const clock = jest.spyOn(Date, "now").mockReturnValue(now + 13 * 3_600_000);
  try { await restoreCart(1); } finally { clock.mockRestore(); }
  expect(amounts()).toEqual([]);
  expect(await AsyncStorage.getItem("cart:1")).toBeNull();
});

it("набранное после запуска главнее того, что на диске; испорченная запись не роняет", async () => {
  useCartStore.getState().add(goods(1));
  await restart();
  const reading = restoreCart(1);
  useCartStore.getState().add(goods(3));
  await reading;
  expect(amounts()).toEqual([[3, "1"]]);
  useCartStore.setState({ carts: {} });
  await settle();
  await AsyncStorage.setItem("cart:1", "{не json");
  await expect(restoreCart(1)).resolves.toBeUndefined();
  expect(amounts()).toEqual([]);
});

it("выход человека свежую корзину не трогает, просроченную убирает", async () => {
  await AsyncStorage.setItem("cart:1", JSON.stringify({ lines: [], savedAt: Date.now() }));
  await AsyncStorage.setItem("cart:8", JSON.stringify({ lines: [], savedAt: Date.now() - 30 * 3_600_000 }));
  await sweepDrafts();
  expect((await AsyncStorage.getAllKeys()).filter(k => k.startsWith("cart:"))).toEqual(["cart:1"]);
});
