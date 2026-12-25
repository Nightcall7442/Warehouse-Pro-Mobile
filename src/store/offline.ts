/**
 * Заказы и отметки курьера, ещё не ушедшие с телефона.
 *
 * Как они уходят — в lib/send-lane: сначала на диск, потом на сервер, по одной и
 * по порядку. Здесь — что в записях, где они лежат и что отправляется.
 */
import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { tt } from "../i18n";
import {
  completeDelivery, createOrder, markDelivered, markFailed, markOutForDelivery,
  type CompleteDeliveryInput, type CreatedOrder, type CreateOrderInput,
} from "../api";
import type { CartLine } from "../lib/cart";
import { orderNews } from "../lib/order-news";
import { adoptOwnerless, currentUserId, giveOwnerless, isOwnedBy } from "../lib/queue-owner";
import { createLane, type Mark, type Queued, type SendStatus, type Submitted } from "../lib/send-lane";
import { forgetFix } from "../lib/user-draft";
import { uuidv4 } from "../lib/uuid";
import { notify } from "./toast";

export { uuidv4 } from "../lib/uuid";
export { isRetryableError } from "../lib/send-error";
export { NO_OWNER, adoptOwnerless, giveOwnerless, isOwnedBy, shouldAutoSync } from "../lib/queue-owner";

const ORDERS_KEY = "pending_orders";
const ACTIONS_KEY = "pending_delivery_actions";
const SHOP_IDS_KEY = "shop_id_map";
/** Сколько пар «временный id → настоящий» помнить: хватает на неделю новых точек. */
const SHOP_IDS_KEEP = 50;

/**
 * Магазин, заведённый без связи (store/shop-queue): сервер о нём ещё не знает.
 *
 * Временный id отрицательный — с настоящим не совпадёт никогда. Заказ на такой
 * магазин ждёт, пока магазин не уйдёт и не получит свой номер.
 */
export function isLocalShopId(id: number): boolean {
  return id < 0;
}

/**
 * Настоящий id магазина по временному, если магазин уже ушёл; иначе как есть.
 *
 * Пара хранится и после того, как магазин покинул очередь: экран заказа мог быть
 * открыт на новой точке, пока она отправлялась, и черновик помнит временный id.
 */
export function resolveShopId(id: number): number {
  if (!isLocalShopId(id)) return id;
  return useOfflineStore.getState().shopIds.find(([local]) => local === id)?.[1] ?? id;
}

export interface OfflineOrder extends Queued {
  id: string;
  input: CreateOrderInput;
  shopName: string;
  status?: SendStatus;
  error?: string;
  /**
   * Сумма, которую агент назвал владельцу магазина при оформлении.
   *
   * Сервер считает итог по своим ценам на момент отправки — и правильно: иначе
   * заказ можно было бы провести по любой цене. Но заказ без связи уходит через
   * часы, и если прайс за это время подняли, магазин надо предупредить заранее,
   * а не у двери (lib/order-news).
   */
  quotedTotal?: number;
  /** Строки с названиями: по ним заказ показывают и исправляют. Серверу они не уходят. */
  lines?: CartLine[];
  /** Имя того, за кем числится продажа: в анкете только номер, а показать и исправить надо без связи. */
  sellerName?: string;
  /** Кто сделал запись; без хозяина она ничья (lib/queue-owner). */
  ownerId?: number;
}

export type DeliveryAction =
  | { type: "markOutForDelivery"; orderId: number }
  | { type: "markDelivered"; orderId: number; cashAmount?: string }
  | { type: "markFailed"; orderId: number; reason?: string }
  | { type: "completeDelivery"; input: CompleteDeliveryInput };

export interface OfflineDeliveryAction extends Queued {
  id: string;
  action: DeliveryAction;
  status?: SendStatus;
  error?: string;
  /** Кто сделал запись; без хозяина она ничья (lib/queue-owner). */
  ownerId?: number;
  /*
    Номер заказа и магазин, снятые в момент отметки: без них строка читается как
    «Доставлен · #417», а заказа без связи под рукой нет. У записей прежних
    сборок этих полей нет.
  */
  orderNumber?: string;
  shopName?: string | null;
  /** Когда сервер принял: список доставок, загруженный раньше, о ней ещё не знает (lib/route). */
  sentAt?: number;
}

/** Номер заказа, к которому относится отложенное действие. */
export function deliveryActionOrderId(action: DeliveryAction): number {
  return action.type === "completeDelivery" ? action.input.orderId : action.orderId;
}

/**
 * Слово отметки — одно на рейс, список заказов и «Не отправлено».
 *
 * Недовоз звался то «Не доставлено», то «Проблема», а полный возврат —
 * «Доставка завершена»: человек искал в списке то, что нажал, и не находил.
 */
export function deliveryActionWord(action: DeliveryAction): string {
  if (action.type === "markOutForDelivery") return tt("Выехал", "Yo'lga chiqdi");
  if (action.type === "markFailed") return tt("Не доставлено", "Yetkazilmadi");
  const result = action.type === "completeDelivery" ? action.input.result : "paid";
  if (result === "returned") return tt("Вернули всё", "Hammasi qaytdi");
  return result === "partial_returned" ? tt("Доставлено, часть вернули", "Yetkazildi, bir qismi qaytdi") : tt("Доставлено", "Yetkazildi");
}

/**
 * Как назвать строку очереди человеку.
 *
 * Живёт здесь, а не на экране, ради записей со старых сборок: у них нет ни
 * номера заказа, ни магазина, и подстановка «#417» остаётся единственным, что о
 * такой записи вообще известно. Развилка нужна одна на приложение — иначе
 * следующий экран, показывающий очередь, забудет про старые записи и упадёт на
 * undefined.
 */
export function deliveryActionTitle(entry: OfflineDeliveryAction): string {
  const what = deliveryActionWord(entry.action);
  const which = entry.orderNumber ?? `#${deliveryActionOrderId(entry.action)}`;
  return entry.shopName ? `${what} · ${which} · ${entry.shopName}` : `${what} · ${which}`;
}

/** Сколько человек ждёт ответа на экране (lib/send-lane, submit). */
interface SubmitOptions {
  patience?: number;
  /** Запись легла на диск: черновик больше не нужен. */
  onSaved?: () => void;
}

interface OfflineStore {
  orders: OfflineOrder[];
  deliveryActions: OfflineDeliveryAction[];
  /** Пары [временный id магазина, настоящий] — см. resolveShopId. */
  shopIds: [number, number][];
  loaded: boolean;
  syncingOrders: boolean;
  syncingActions: boolean;
  load: () => Promise<void>;
  /** Записи без хозяина — этому хозяину, в памяти и на диске (зовёт auth перед стиранием профиля). */
  settleOwnerless: (ownerId: number) => Promise<void>;
  /**
   * Записать и сразу отправить. Хозяина снимает экран до запроса: ответ 401
   * обнуляет вошедшего раньше, чем запись дойдёт до диска.
   */
  submitOrder: (order: OfflineOrder, options?: SubmitOptions) => Promise<Submitted<CreatedOrder>>;
  submitDelivery: (action: OfflineDeliveryAction, options?: SubmitOptions) => Promise<Submitted<unknown>>;
  /** Только записать: уйдёт с ближайшим проходом. Возвращает, легла ли на диск. */
  addOrder: (order: OfflineOrder) => Promise<boolean>;
  addDeliveryAction: (action: OfflineDeliveryAction) => Promise<boolean>;
  /** Отправить накопленное. now — нажал человек. */
  syncAll: (options?: { now?: boolean }) => Promise<{ synced: number; failed: number }>;
  syncDeliveryActions: (options?: { now?: boolean }) => Promise<{ synced: number; failed: number }>;
  retry: (id: string) => Promise<boolean>;
  retryDeliveryAction: (id: string) => Promise<boolean>;
  /** Убрать можно только своё: заказ могли передать другому курьеру, и чужая отметка видна на его карточке. */
  remove: (id: string) => Promise<void>;
  discardDeliveryAction: (id: string) => Promise<void>;
  /** Магазин из очереди получил настоящий id: переписать ждущие его заказы. */
  remapShopId: (localId: number, serverId: number) => Promise<void>;
}

async function read<T>(key: string): Promise<T[]> {
  try { const raw = await AsyncStorage.getItem(key); return raw ? (JSON.parse(raw) as T[]) : []; }
  catch { return []; }
}

/**
 * На рабочих телефонах кончается место: запись остаётся только в памяти и
 * пропадает с приложением. Поэтому ответ — легла ли она на диск.
 */
async function write(key: string, value: unknown): Promise<boolean> {
  try { await AsyncStorage.setItem(key, JSON.stringify(value)); return true; }
  catch (e) {
    if (__DEV__) console.warn(`[offline] ${key}:`, e);
    return false;
  }
}

/** Летели, когда приложение закрылось, — снова ждут: повтор с тем же ключом безвреден. */
const landed = <T extends { status?: SendStatus }>(list: T[]): T[] =>
  list.map(e => (e.status === "sending" || e.status === "syncing" ? { ...e, status: "pending" as const } : e));

/** Состояние «отправляется» диску ни к чему. */
const inFlight = (mark: Mark) => mark.status === "sending" || mark.status === "syncing";

const LOST = { result: "lost", why: "", error: null } as const;

export const useOfflineStore = create<OfflineStore>((set, get) => {
  // На диск — только неотправленное: с отправленным строка росла годами до
  // предела хранилища, читалась как «пусто», и следующая запись стирала всё.
  const saveOrders = (orders: OfflineOrder[]) => { set({ orders }); return write(ORDERS_KEY, orders.filter(o => !o.synced)); };
  const saveActions = (deliveryActions: OfflineDeliveryAction[]) => { set({ deliveryActions }); return write(ACTIONS_KEY, deliveryActions.filter(a => !a.synced)); };

  const orderLane = createLane<OfflineOrder, CreatedOrder>({
    name: "orders",
    list: () => get().orders,
    idOf: o => o.id,
    // Ключ попытки: нажали «Подтвердить» ещё раз — это тот же заказ.
    about: o => o.input.idempotencyKey ?? o.id,
    ready: o => !isLocalShopId(o.input.shopId),
    mark: async (id, mark) => {
      const orders = get().orders.map(o => (o.id === id ? { ...o, ...mark } : o));
      if (!inFlight(mark)) return saveOrders(orders);
      set({ orders });
      return true;
    },
    // Из памяти отправленный не уходит: по нему визит знает, что заказ был.
    settle: async (order, answer, seen) => {
      const news = seen ? null : orderNews(order, answer);
      if (news) notify[news.tone](news.text);
      forgetFix(order.ownerId, order.input.idempotencyKey);
      return saveOrders(get().orders.map(o => (o.id === order.id ? { ...o, synced: true, status: "pending", error: undefined } : o)));
    },
    drop: ids => saveOrders(get().orders.filter(o => !ids.includes(o.id))),
    // Время — из записи: заказ, набранный вечером, вечерним и останется.
    send: o => createOrder({ ...o.input, recordedAt: o.createdAt }),
    running: syncingOrders => set({ syncingOrders }),
    refused: (o, why) => notify.error(tt(`${o.shopName}: заказ не принят. ${why}`, `${o.shopName}: buyurtma qabul qilinmadi. ${why}`)),
  });

  const actionLane = createLane<OfflineDeliveryAction, unknown>({
    name: "deliveries",
    list: () => get().deliveryActions,
    idOf: a => a.id,
    about: a => String(deliveryActionOrderId(a.action)),
    mark: async (id, mark) => {
      const actions = get().deliveryActions.map(a => (a.id === id ? { ...a, ...mark } : a));
      if (!inFlight(mark)) return saveActions(actions);
      set({ deliveryActions: actions });
      return true;
    },
    settle: action => saveActions(get().deliveryActions.map(a => (a.id === action.id ? { ...a, synced: true, sentAt: Date.now(), status: "pending", error: undefined } : a))),
    drop: ids => saveActions(get().deliveryActions.filter(a => !ids.includes(a.id))),
    // Время отметки — из записи: доставка в 23:50 без связи остаётся во
    // вчерашнем дне, а не уезжает в следующий вместе с отправкой.
    send: ({ action, createdAt }) => (
      action.type === "markOutForDelivery" ? markOutForDelivery(action.orderId)
        : action.type === "markDelivered" ? markDelivered(action.orderId, action.cashAmount, createdAt)
        : action.type === "completeDelivery" ? completeDelivery({ ...action.input, recordedAt: createdAt })
        : markFailed(action.orderId, action.reason, createdAt)
    ),
    running: syncingActions => set({ syncingActions }),
    refused: (a, why) => notify.error(tt(`${deliveryActionTitle(a)}: отметка не принята. ${why}`, `${deliveryActionTitle(a)}: belgi qabul qilinmadi. ${why}`)),
  });

  /** Записать. null — вошедшего нет: ничьё уходило бы под первым, кто войдёт. */
  async function putOrder(order: OfflineOrder, status: SendStatus): Promise<{ entry: OfflineOrder; saved: boolean; again: boolean } | null> {
    const ownerId = order.ownerId ?? currentUserId();
    if (ownerId == null) return null;
    // Сразу после запуска очередь ещё читается: запись поверх пустой памяти
    // стирала с диска всё, что копилось без связи.
    if (!get().loaded) await get().load();
    const entry: OfflineOrder = {
      ...order, ownerId, status,
      // Магазин мог уйти, пока экран заказа был открыт. Ключ — с первой попытки:
      // с новым сервер не узнал бы заказ, ответ на который потерялся.
      input: { ...order.input, shopId: resolveShopId(order.input.shopId), idempotencyKey: order.input.idempotencyKey ?? uuidv4() },
    };
    const replaced = orderLane.replacedBy(entry);
    const saved = await saveOrders([...get().orders.filter(o => !replaced.includes(o.id)), entry]);
    return { entry, saved, again: replaced.length > 0 };
  }

  async function putAction(action: OfflineDeliveryAction, status: SendStatus): Promise<{ entry: OfflineDeliveryAction; saved: boolean } | null> {
    const ownerId = action.ownerId ?? currentUserId();
    if (ownerId == null) return null;
    if (!get().loaded) await get().load();
    const entry: OfflineDeliveryAction = { ...action, ownerId, status };
    const replaced = actionLane.replacedBy(entry);
    const saved = await saveActions([...get().deliveryActions.filter(a => !replaced.includes(a.id)), entry]);
    return { entry, saved };
  }

  /** Чтение с диска одно: второе, вернувшееся позже, стёрло бы из памяти новую запись. */
  let reading: Promise<void> | null = null;

  return {
    orders: [],
    deliveryActions: [],
    shopIds: [],
    loaded: false,
    syncingOrders: false,
    syncingActions: false,

    load: () => (get().loaded ? Promise.resolve() : (reading ??= (async () => {
      const [orders, actions, shopIds] = await Promise.all([read<OfflineOrder>(ORDERS_KEY), read<OfflineDeliveryAction>(ACTIONS_KEY), read<[number, number]>(SHOP_IDS_KEY)]);
      const [ownOrders, ownActions] = await Promise.all([adoptOwnerless(orders), adoptOwnerless(actions)]);
      set({ orders: landed(ownOrders ?? orders), deliveryActions: landed(ownActions ?? actions), shopIds, loaded: true });
      // Привязка — сразу на диск: см. adoptOwnerless.
      if (ownOrders) await saveOrders(get().orders);
      if (ownActions) await saveActions(get().deliveryActions);
    })().finally(() => { reading = null; }))),

    settleOwnerless: async (ownerId) => {
      if (!get().loaded) await get().load();
      const orders = giveOwnerless(get().orders, ownerId);
      const actions = giveOwnerless(get().deliveryActions, ownerId);
      if (orders) await saveOrders(orders);
      if (actions) await saveActions(actions);
    },

    submitOrder: async (order, { patience, onSaved } = {}) => {
      const put = await putOrder(order, isLocalShopId(resolveShopId(order.input.shopId)) ? "pending" : "sending");
      if (!put) return LOST;
      if (put.saved) onSaved?.();
      // Его магазин ещё не ушёл — уходить не с чем (см. isLocalShopId).
      if (isLocalShopId(put.entry.input.shopId)) {
        if (put.saved) return { result: "waiting", failure: "slow", why: "" };
        await orderLane.drop(put.entry.id);
        return LOST;
      }
      return orderLane.submit(put.entry.id, put.saved, patience, put.again);
    },

    submitDelivery: async (action, { patience, onSaved } = {}) => {
      const put = await putAction(action, "sending");
      if (!put) return LOST;
      if (put.saved) onSaved?.();
      return actionLane.submit(put.entry.id, put.saved, patience);
    },

    addOrder: async (order) => (await putOrder(order, "pending"))?.saved ?? false,
    addDeliveryAction: async (action) => (await putAction(action, "pending"))?.saved ?? false,

    // Приложение могла разбудить сама система: экранов нет, очередь с диска никто не читал.
    syncAll: options => get().load().then(() => orderLane.pass(options)),
    syncDeliveryActions: options => get().load().then(() => actionLane.pass(options)),
    retry: id => orderLane.retry(id),
    retryDeliveryAction: id => actionLane.retry(id),
    remove: async (id) => {
      const order = get().orders.find(o => o.id === id);
      if (!order || !isOwnedBy(order, currentUserId())) return;
      forgetFix(order.ownerId, order.input.idempotencyKey);
      await orderLane.drop(id);
    },
    discardDeliveryAction: async (id) => {
      if (isOwnedBy(get().deliveryActions.find(a => a.id === id) ?? {}, currentUserId())) await actionLane.drop(id);
    },

    remapShopId: async (localId, serverId) => {
      // Очередь пишется ниже целиком: не прочитанная с диска, она записалась бы пустой.
      if (!get().loaded) await get().load();
      const pair: [number, number] = [localId, serverId];
      const shopIds = [...get().shopIds.filter(([local]) => local !== localId), pair].slice(-SHOP_IDS_KEEP);
      set({ shopIds });
      // Пара нужна только черновику; сами заказы переписаны строкой ниже.
      await write(SHOP_IDS_KEY, shopIds);
      await saveOrders(get().orders.map(o => (o.input.shopId === localId ? { ...o, input: { ...o.input, shopId: serverId } } : o)));
    },
  };
});
