import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { bumpLine, cartSummary, putLine, type CartLine } from "../lib/cart";
import { useAuthStore } from "./auth";

/*
  Корзина каталога: строки копятся на телефоне, заказ оформляется один раз.

  Значок корзины на карточке товара выглядел как «положить в корзину», а на
  деле сразу создавал заказ на ОДИН товар: магазин → способ оплаты →
  «Подтвердить». Хозяин магазина называл пять позиций — агент, нажимая
  корзину пять раз, создавал пять заказов на один магазин: в офисе пять
  накладных, курьеру пять строк, долг раздроблен. Теперь корзина копит
  строки, а внизу каталога — «В заказе: 3 товара · 120 000 → Оформить», и
  это обычный экран нового заказа с готовыми строками.

  Лежит и на диске: телефон с малой памятью закрывает приложение, стоит
  ответить на звонок, и корзина на двадцать позиций пропадала целиком. Через
  полдня её уже не поднимают: вчерашние товары попали бы в заказ другому
  магазину.

  Корзина — у каждого своя (по номеру человека). Память процесса переживает
  смену входа: на сменном телефоне Б после входа видел на каталоге «В заказе:
  N товаров → Оформить» с позициями А и оформлял их заказом под собой. Потом
  корзина стала одной с пометкой хозяина — и первое же «+» у Б стирало
  корзину А, а заказ Б её чистил. Теперь Б видит, пополняет и чистит только
  свою, а корзина А ждёт его повторного входа после 401. Без вошедшего строке
  лечь некуда — «+» ничего не делает.
*/
interface CartState {
  /** Строки по номеру человека; читать их может только он (myCartLines). */
  carts: Record<number, CartLine[]>;
  add: (p: { id: number; name: string; unitPrice: string; available?: string | null; unit?: string }, delta?: number) => void;
  /** Набрали число: ровно столько, а ноль — убрать. */
  put: (p: { id: number; name: string; unitPrice: string; available?: string | null; unit?: string }, amount: number) => void;
  /** Опустошить корзину этого человека; по умолчанию — вошедшего. */
  clear: (ownerId?: number) => void;
}

const NONE: CartLine[] = [];

export const useCartStore = create<CartState>((set) => ({
  carts: {},
  add: (p, delta = 1) => {
    const ownerId = useAuthStore.getState().user?.id;
    if (ownerId == null) return;
    set(s => ({ carts: { ...s.carts, [ownerId]: bumpLine(s.carts[ownerId] ?? NONE, p, delta) } }));
  },
  put: (p, amount) => {
    const ownerId = useAuthStore.getState().user?.id;
    if (ownerId == null) return;
    set(s => ({ carts: { ...s.carts, [ownerId]: putLine(s.carts[ownerId] ?? NONE, p, amount) } }));
  },
  clear: (ownerId = useAuthStore.getState().user?.id) => {
    if (ownerId == null) return;
    set(s => {
      const carts = { ...s.carts };
      delete carts[ownerId];
      return { carts };
    });
  },
}));

/** Дольше рабочего дня корзина на диске не живёт. */
const KEPT_MS = 12 * 60 * 60 * 1000;
const slot = (ownerId: number | string) => `cart:${ownerId}`;

useCartStore.subscribe((now, before) => {
  for (const id of new Set([...Object.keys(now.carts), ...Object.keys(before.carts)])) {
    const lines = now.carts[Number(id)];
    if (lines === before.carts[Number(id)]) continue;
    // Не записалась — не беда: в памяти она та же, пропадёт только страховка.
    void (lines?.length ? AsyncStorage.setItem(slot(id), JSON.stringify({ lines, savedAt: Date.now() })) : AsyncStorage.removeItem(slot(id))).catch(() => {});
  }
});

/** Поднять корзину человека после запуска. Набранное с тех пор главнее того, что на диске. */
export async function restoreCart(ownerId: number): Promise<void> {
  if (useCartStore.getState().carts[ownerId]) return;
  let lines: CartLine[] = [];
  try {
    const kept = JSON.parse((await AsyncStorage.getItem(slot(ownerId))) ?? "null") as { lines: CartLine[]; savedAt: number } | null;
    if (!kept) return;
    if (!(Date.now() - kept.savedAt <= KEPT_MS)) { await AsyncStorage.removeItem(slot(ownerId)); return; }
    lines = kept.lines.filter(l => l.productId > 0 && Number(l.quantity) > 0);
  } catch { return; }
  if (lines.length === 0) return;
  useCartStore.setState(s => (s.carts[ownerId] ? s : { carts: { ...s.carts, [ownerId]: lines } }));
}

/** Строки корзины вошедшего — для экрана заказа. Чужая корзина для него пуста. */
export function myCartLines(): CartLine[] {
  const userId = useAuthStore.getState().user?.id;
  return (userId != null && useCartStore.getState().carts[userId]) || NONE;
}

/** То же, подпиской — для каталога. */
export function useMyCartLines(): CartLine[] {
  const userId = useAuthStore(s => s.user?.id);
  return useCartStore(s => (userId != null && s.carts[userId]) || NONE);
}

/** Сколько позиций и на сколько — для плашки внизу каталога. */
export function useCartSummary(): { count: number; total: number; units: number } {
  const lines = useMyCartLines();
  const { count, total } = cartSummary(lines);
  return { count, total, units: lines.reduce((n, l) => n + Number(l.quantity || 0), 0) };
}
