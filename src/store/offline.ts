import { create } from "zustand";
import { errorText } from "../lib/error-text";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuthStore, cachedProfileId } from "./auth";
import { notify } from "./toast";
import { tt } from "../i18n";
import { CreateOrderInput, createOrder, markOutForDelivery, markDelivered, markFailed, rescheduleDelivery, completeDelivery, CompleteDeliveryInput } from "../api";
import type { DeliveryFailReason } from "../lib/delivery-fail-reason";

const S4 = () => ((1 + Math.random()) * 0x10000 | 0).toString(16).substring(1);

/**
 * A UUID the server will actually accept.
 *
 * RFC 4122 pins two things: the version nibble (the "4") and the variant
 * nibble, which must be 8, 9, a or b. This generator set the version but left
 * the variant to chance, so three keys out of four were malformed — and the
 * server validates with z.string().uuid(), which checks both. Every affected
 * order came back "Invalid UUID" / 400 and simply could not be placed.
 *
 * The bug was invisible until idempotency keys started being sent on the first
 * online attempt; before that only re-sends from the offline queue carried one.
 */
export function uuidv4() {
  const variant = "89ab"[(Math.random() * 4) | 0];
  return `${S4()}${S4()}-${S4()}-4${S4().slice(0, 3)}-${variant}${S4().slice(0, 3)}-${S4()}${S4()}${S4()}`;
}

const STORAGE_KEY = "pending_orders";
const DELIVERY_ACTIONS_KEY = "pending_delivery_actions";
const SHOP_IDS_KEY = "shop_id_map";
/** Сколько пар «временный id → настоящий» помнить: хватает на неделю новых точек. */
const SHOP_IDS_KEEP = 50;

/**
 * Магазин, заведённый без связи (store/shop-queue): сервер о нём ещё не знает.
 *
 * Временный id отрицательный — с настоящим не совпадёт никогда. Заказ на такой
 * магазин ждёт в очереди, пока магазин не уйдёт и не получит свой номер:
 * отправленный с временным id, он лёг бы на чужую точку или получил отказ.
 */
export function isLocalShopId(id: number): boolean {
  return id < 0;
}

/**
 * Настоящий id магазина по временному, если магазин уже ушёл; иначе как есть.
 *
 * Пара хранится и после того, как запись магазина покинула очередь: экран
 * заказа мог быть открыт на новой точке, пока она отправлялась, и черновик
 * помнит временный id после перезапуска.
 */
export function resolveShopId(id: number): number {
  if (!isLocalShopId(id)) return id;
  return useOfflineStore.getState().shopIds.find(([local]) => local === id)?.[1] ?? id;
}

export interface OfflineOrder {
  id: string;
  input: CreateOrderInput;
  shopName: string;
  createdAt: string;
  synced: boolean;
  status?: "pending" | "syncing" | "failed";
  error?: string;
  retryable?: boolean; // true = network error (retry), false = business error (don't retry)
  /**
   * Сумма, которую агент назвал владельцу магазина при оформлении.
   *
   * Сервер считает итог по СВОИМ ценам на момент отправки, а не по присланным
   * — и правильно делает: иначе приложение могло бы провести заказ по любой
   * цене. Но заказ, оформленный офлайн, уходит спустя часы, и если за это
   * время подняли прайс, накладная придёт на другую сумму, чем записано на
   * бумаге у владельца. Сохранённая здесь цифра позволяет заметить это сразу
   * после отправки и предупредить магазин заранее, а не у двери.
   */
  quotedTotal?: number;
  /**
   * Кто создал запись. Проставляется при постановке в очередь.
   *
   * Телефон в поле часто общий: агент сдаёт смену и передаёт его сменщику.
   * Без этой пометки очередь агента А уходила на сервер под токеном агента Б —
   * сервер берёт автора из сессии, а не из запроса. Заказы, выручка и комиссия
   * записывались не тому человеку, а отложенные действия курьера отваливались
   * с «заказ не назначен на вас».
   *
   * Поле необязательное только ради записей прежних сборок: при чтении с диска
   * они получают хозяина по профилю телефона или помечаются ничьими
   * (adoptOwnerless). Запись без хозяина не показывается и не уходит никому.
   */
  ownerId?: number;
}

/*
  «Не доставлено» несёт причину кодом (reasonCode) и пояснение; reason —
  свободный текст из очереди прежних сборок: такие записи могут лежать на
  телефоне после обновления и уходят как были (сервер узнаёт их тексты).

  «Перенести» — своя отметка: заказ остаётся за курьером и вернётся в его
  список в день date.

  lat/lng — где нажата отметка (lib/mark-place), снятые в момент нажатия:
  точка в момент отправки из очереди была бы уже не у магазина.
*/
export type DeliveryAction =
  | { type: "markOutForDelivery"; orderId: number }
  | { type: "markDelivered"; orderId: number; cashAmount?: string; lat?: string; lng?: string }
  | { type: "markFailed"; orderId: number; reason?: string; reasonCode?: DeliveryFailReason; note?: string; lat?: string; lng?: string }
  | { type: "reschedule"; orderId: number; date: string; reasonCode?: DeliveryFailReason; note?: string; lat?: string; lng?: string }
  | { type: "completeDelivery"; input: CompleteDeliveryInput };

export interface OfflineDeliveryAction {
  id: string;
  action: DeliveryAction;
  createdAt: string;
  synced: boolean;
  status?: "pending" | "syncing" | "failed";
  error?: string;
  retryable?: boolean;
  /**
   * Кто создал запись. Проставляется при постановке в очередь.
   *
   * Телефон в поле часто общий: агент сдаёт смену и передаёт его сменщику.
   * Без этой пометки очередь агента А уходила на сервер под токеном агента Б —
   * сервер берёт автора из сессии, а не из запроса. Заказы, выручка и комиссия
   * записывались не тому человеку, а отложенные действия курьера отваливались
   * с «заказ не назначен на вас».
   *
   * Необязательное — см. то же поле у OfflineOrder.
   */
  ownerId?: number;

  /*
    Номер заказа и название магазина, снятые в момент постановки в очередь.

    Без них строка очереди читается как «Доставлен · #417»: агент не знает, о
    каком магазине речь, пока не откроет заказ, — а заказа без сети под рукой
    нет. Поля необязательные: записи со старых сборок их не имеют и должны
    синхронизироваться по-прежнему.
  */
  orderNumber?: string;
  shopName?: string | null;
}

/** Номер заказа, к которому относится отложенное действие. */
export function deliveryActionOrderId(action: DeliveryAction): number {
  return action.type === "completeDelivery" ? action.input.orderId : action.orderId;
}

/** Слово отметки на языке телефона — считается при обращении, а не при загрузке. */
function actionLabel(type: DeliveryAction["type"]): string {
  switch (type) {
    case "markOutForDelivery": return tt("Выезд", "Yo'lga chiqish");
    case "markDelivered": return tt("Доставлен", "Yetkazildi");
    case "completeDelivery": return tt("Доставка завершена", "Yetkazish yakunlandi");
    case "markFailed": return tt("Проблема", "Muammo");
    case "reschedule": return tt("Перенос", "Ko'chirish");
  }
}

/**
 * Одна отметка — на сервер. Общая для прохода очереди и для «Повторить».
 *
 * Время отметки — из очереди (createdAt): доставка в 23:50 без связи
 * остаётся во вчерашнем дне, а не уезжает в следующий с отправкой.
 *
 * У «не доставлено» и «перенести» ещё и ключ — id записи. Сервер раньше
 * считал повтором любое «не доставлено» по снятому с курьера заказу, кто бы
 * его ни прислал, а журнал попыток без ключа писал бы потерянный ответ
 * второй строкой: курьеру — лишний срыв в KPI. С ключом повтор той же записи
 * сервер узнаёт и второй раз не пишет.
 */
function sendDeliveryAction(entry: OfflineDeliveryAction): Promise<unknown> {
  const { action } = entry;
  switch (action.type) {
    case "markOutForDelivery": return markOutForDelivery(action.orderId);
    case "markDelivered": return markDelivered(action.orderId, action.cashAmount, entry.createdAt, { lat: action.lat, lng: action.lng });
    case "completeDelivery": return completeDelivery({ ...action.input, recordedAt: entry.createdAt });
    case "markFailed": return markFailed(action.orderId, action.reason, {
      reasonCode: action.reasonCode, note: action.note, recordedAt: entry.createdAt, idempotencyKey: entry.id,
      lat: action.lat, lng: action.lng,
    });
    case "reschedule": return rescheduleDelivery(action.orderId, action.date, {
      reasonCode: action.reasonCode, note: action.note, recordedAt: entry.createdAt, idempotencyKey: entry.id,
      lat: action.lat, lng: action.lng,
    });
  }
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
  const what = actionLabel(entry.action.type);
  const which = entry.orderNumber ?? `#${deliveryActionOrderId(entry.action)}`;
  return entry.shopName ? `${what} · ${which} · ${entry.shopName}` : `${what} · ${which}`;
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
   * Ставит запись в очередь. Возвращает, дошла ли она до диска.
   *
   * Раньше возвращалось void, и экран заказа считал постановку в очередь
   * всегда удавшейся. При переполненном хранилище заказ оставался только в
   * памяти, а экран стирал черновик и закрывался — заказ исчезал вместе с
   * процессом. Теперь вызывающий может не стирать черновик и сказать агенту
   * правду.
   */
  addOrder: (order: OfflineOrder) => Promise<boolean>;
  addDeliveryAction: (action: OfflineDeliveryAction) => Promise<boolean>;
  syncAll: () => Promise<{ synced: number; failed: number }>;
  syncDeliveryActions: () => Promise<{ synced: number; failed: number }>;
  remove: (id: string) => Promise<void>;
  discardDeliveryAction: (id: string) => Promise<void>;
  clear: () => Promise<void>;
  retry: (id: string) => Promise<boolean>;
  retryDeliveryAction: (id: string) => Promise<boolean>;
  /** Магазин из очереди получил настоящий id: переписать ждущие его заказы. */
  remapShopId: (localId: number, serverId: number) => Promise<void>;
}

async function readQueue(): Promise<OfflineOrder[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Запись очереди на диск.
 *
 * Сбой здесь означал тихую потерю работы: заказ оставался только в памяти, в
 * списке отложенных выглядел сохранённым, и исчезал при первом же перезапуске
 * приложения — а перезапускает его система сама, когда телефон лежит в кармане
 * и памяти не хватает. Причина у сбоя приземлённая: на рабочих телефонах
 * кончается место.
 *
 * Молчать об этом нельзя: агент должен знать, что заказ надо продиктовать в
 * офис, а не обнаружить пропажу вечером.
 *
 * Признак успеха возвращается наверх: одного тоста мало. Экран заказа
 * показывал свой тост «Заказ сохранён офлайн» сразу после этого и затирал
 * предупреждение, а заодно стирал черновик и закрывался.
 */
async function writeQueue(orders: OfflineOrder[]): Promise<boolean> {
  try {
    // На диск — только неотправленное. Отправленные записи (полный состав
    // заказа каждая) копились годами: строка AsyncStorage росла до предела
    // (~2 МБ на Android), переставала читаться как «пусто», и следующая
    // запись затирала все ещё не ушедшие заказы.
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(orders.filter(o => !o.synced)));
    return true;
  } catch (e) {
    if (__DEV__) console.warn("[OfflineStore] Failed to write queue:", e);
    notify.error(tt("Не удалось сохранить заказ на телефон — освободите место и передайте заказ в офис", "Buyurtmani telefonga saqlab bo'lmadi — joy bo'shating va buyurtmani ofisga yetkazing"));
    return false;
  }
}

async function readDeliveryActionsQueue(): Promise<OfflineDeliveryAction[]> {
  try {
    const raw = await AsyncStorage.getItem(DELIVERY_ACTIONS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function readShopIds(): Promise<[number, number][]> {
  try {
    const raw = await AsyncStorage.getItem(SHOP_IDS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/** Как и writeQueue: возвращает, дошла ли запись до диска. */
async function writeDeliveryActionsQueue(actions: OfflineDeliveryAction[]): Promise<boolean> {
  try {
    await AsyncStorage.setItem(DELIVERY_ACTIONS_KEY, JSON.stringify(actions.filter(a => !a.synced)));
    return true;
  } catch (e) {
    if (__DEV__) console.warn("[OfflineStore] Failed to write delivery actions queue:", e);
    notify.error(tt("Не удалось сохранить отметку о доставке — освободите место на телефоне", "Yetkazish belgisini saqlab bo'lmadi — telefonda joy bo'shating"));
    return false;
  }
}

/**
 * Is this worth trying again, or did the server genuinely refuse the request?
 *
 * The distinction is what the agent sees: a retryable entry is "not sent yet",
 * a non-retryable one is "this order will never go through, deal with it".
 * Getting it backwards is expensive — an agent told their order failed for good
 * simply re-enters it, and that fresh submission carries a new idempotency key,
 * so it lands as a real duplicate the office has to unpick.
 *
 * The question is really "did the server decide anything?", and the HTTP status
 * cannot answer it here: most of the API rejects with a plain `throw new Error`,
 * which tRPC maps to 500, so "этот магазин удалён" and a crashed server arrive
 * with the identical status. What separates them is the tRPC error envelope —
 * present only when the request reached a handler that deliberately refused it.
 *
 * A bare 5xx with no envelope is the proxy or the platform talking: a restart
 * mid-deploy, a gateway timeout. Those must be retried, and the old code never
 * did — its `msg.includes("status 5")` check could not match what axios
 * actually writes, "Request failed with status code 502". An agent shown that
 * as a permanent failure simply re-enters the order by hand, and the fresh
 * submission carries a new idempotency key, so it lands as a real duplicate.
 */
export function isRetryableError(e: unknown): boolean {
  const err = e as {
    serverRejected?: boolean;
    trpcMessage?: string;
    response?: { status?: number };
  };

  const status = err?.response?.status;
  if (typeof status === "number") {
    // Разбор статуса стоит ВЫШЕ разбора конверта, и это принципиально.
    //
    // Раньше первой строкой шла проверка конверта, а 401 сервер отдаёт именно
    // конвертом tRPC — то есть с trpcMessage и serverRejected. Из-за этого вся
    // ветка со статусами была для 401/403 недостижима, и истёкший за ночь
    // токен помечал все накопленные за смену заказы retryable:false. После
    // такого их не берёт ни один автоматический проход (shouldAutoSync), и
    // повторный вход не помогает: в баннере остаются красные строки, которые
    // агент может только удалить, потеряв работу целиком.
    //
    // Истёкшая или отозванная сессия — не отказ по существу заказа. Заказ не
    // рассматривали; его надо отправить снова, когда человек войдёт заново.
    //
    // 403 входит сюда вместе с 401, и это сознательный выбор в пользу работы
    // агента. Клиент не может отличить «этот заказ не ваш» от «у организации
    // кончилась подписка» — оба приходят как FORBIDDEN. Первый случай сюда всё
    // равно не доходит: чужие записи отсеивает проверка владельца в
    // shouldAutoSync. Второй — обычное дело в этом продукте, и после продления
    // в офисе смена агента должна уехать сама, а не ждать, пока он вручную
    // ткнёт «Повторить» на каждой из пятнадцати красных строк.
    //
    // Цена ошибки несимметрична: лишние попытки — это шум в сети, застрявшая
    // очередь — это потерянный день работы.
    if (status === 401 || status === 403) return true;
    // 408 Request Timeout и 429 Too Many Requests — временные, хотя и 4xx.
    if (status === 408 || status === 429) return true;
    // Сервер принял и отказал по существу (нет товара, магазин удалён).
    // Повтор ничего не изменит.
    if (err?.serverRejected || err?.trpcMessage) return false;
    // 5xx without an envelope never reached a handler — infrastructure, not a verdict.
    return status >= 500;
  }

  // Ответа не было вовсе, но конверт остался — так выглядит ошибка, поднятая
  // из tRPC без HTTP-статуса. Решение сервером принято.
  if (err?.serverRejected || err?.trpcMessage) return false;

  if (!(e instanceof Error)) return false;
  const msg = e.message.toLowerCase();
  // No response came back at all: the request never landed, so nothing was decided.
  if (msg.includes("network") || msg.includes("timeout") || msg.includes("fetch")) return true;
  if (msg.includes("econnrefused") || msg.includes("econnreset") || msg.includes("aborted")) return true;
  // Fallback for an error that lost its response object (e.g. rehydrated from storage).
  if (/status(?: code)? 5\d\d/.test(msg)) return true;
  return false;
}

/**
 * Should an automatic sync pass pick this entry up?
 *
 * `retryable` was being written on every failure and then read by nobody — both
 * queues selected on `!synced` alone. So an entry the server had refused for
 * good (a deleted product, a shop that no longer exists) was re-sent on every
 * launch and every reconnect, forever, and sat in the agent's list as a red
 * item they had no way to clear short of reinstalling the app.
 *
 * `undefined` means never attempted, which is exactly what should be sent.
 * Only an explicit `false` — the server answered and refused — is skipped, and
 * only for automatic passes: the manual retry button still forces an attempt,
 * since the underlying cause may since have been fixed in the office.
 */
/**
 * Годится ли запись к отправке прямо сейчас.
 *
 * Кроме собственного состояния записи учитывается, кто сейчас в приложении:
 * чужую запись отправлять нельзя — сервер запишет её на текущего пользователя.
 * Она остаётся в очереди и уйдёт, когда её автор снова войдёт.
 *
 * «Кто сейчас» неизвестен — тоже нельзя. На холодном старте проход стартовал,
 * пока сессия ещё читалась с диска: пользователя нет, и запись с владельцем
 * уходила под тем токеном, который окажется первым. На общем телефоне это
 * заказы агента А на счету агента Б.
 */
export function shouldAutoSync(
  entry: { synced: boolean; retryable?: boolean; ownerId?: number },
  currentUserId?: number,
): boolean {
  if (entry.synced || entry.retryable === false) return false;
  return isOwnedBy(entry, currentUserId);
}

/**
 * Своя ли запись: хозяин известен, и это вошедший.
 *
 * Одно правило на все очереди, списки и плашку. Запись без хозяина — ничья
 * для всех: раньше она считалась «старой» и доставалась любому вошедшему, а
 * без хозяина запись ложилась как раз после 401 — и заказ агента А уходил
 * под сменщиком Б. Хозяина записям прежних сборок даёт adoptOwnerless.
 */
export function isOwnedBy(entry: { ownerId?: number }, userId: number | null | undefined): boolean {
  return entry.ownerId != null && entry.ownerId === userId;
}

/** Хозяин «никто»: настоящий номер человека положительный и с ним не совпадёт. */
export const NO_OWNER = -1;

/**
 * Записи прежних сборок без хозяина — привязать при чтении с диска.
 *
 * Боевая сборка до этой правки клала заказ или отметку в очередь без хозяина,
 * если ответ 401 успевал обнулить вошедшего, и такая запись уходила под
 * первым же вошедшим — на сменном телефоне под сменщиком. Хозяин у неё почти
 * наверняка тот, чей профиль лежит на телефоне: 401 профиль не стирает, а
 * вход другого человека его заменил бы — но прежняя сборка к тому времени
 * уже отправила бы запись под ним, и лежать ей было бы незачем.
 *
 * Профиля нет — хозяина не назвать: запись помечается ничьей (NO_OWNER) и
 * больше не показывается и не уходит. Помечается на диске, а не остаётся
 * пустой: иначе следующее чтение отдало бы её тому, кто войдёт потом.
 * Профиль не прочитался — не решаем ничего: записи остаются без хозяина,
 * то есть ничьими, до следующего чтения.
 *
 * Возвращает новый список, если кого-то привязали, иначе null.
 */
export async function adoptOwnerless<T extends { ownerId?: number }>(list: T[]): Promise<T[] | null> {
  if (!list.some(e => e.ownerId == null)) return null;
  const profile = await cachedProfileId();
  if (profile === undefined) return null;
  return giveOwnerless(list, profile ?? NO_OWNER);
}

/** Записям без хозяина — этого хозяина. null — таких записей нет. */
export function giveOwnerless<T extends { ownerId?: number }>(list: T[], ownerId: number): T[] | null {
  return list.some(e => e.ownerId == null) ? list.map(e => (e.ownerId == null ? { ...e, ownerId } : e)) : null;
}

/**
 * Кто сейчас вошёл.
 *
 * Обычный импорт, а не отложенный: отложенный не работает в тестовой среде без
 * особого флага, и владелец записи там молча оставался бы пустым — то есть
 * проверка, ради которой всё делается, в тестах бы не работала. Цикла здесь
 * нет: auth про очередь не знает.
 */
function currentUserId(): number | undefined {
  return useAuthStore.getState().user?.id;
}

export const useOfflineStore = create<OfflineStore>((set, get) => ({
  orders: [],
  deliveryActions: [],
  shopIds: [],
  loaded: false,
  syncingOrders: false,
  syncingActions: false,

  load: async () => {
    const [orders, deliveryActions, shopIds] = await Promise.all([readQueue(), readDeliveryActionsQueue(), readShopIds()]);
    const [ownOrders, ownActions] = await Promise.all([adoptOwnerless(orders), adoptOwnerless(deliveryActions)]);
    set({ orders: ownOrders ?? orders, deliveryActions: ownActions ?? deliveryActions, shopIds, loaded: true });
    // Привязка — сразу на диск: см. adoptOwnerless.
    if (ownOrders) await writeQueue(ownOrders);
    if (ownActions) await writeDeliveryActionsQueue(ownActions);
  },

  settleOwnerless: async (ownerId) => {
    // Не прочитанная ещё очередь в памяти пуста: запись поверх стёрла бы диск.
    if (!get().loaded) await get().load();
    const orders = giveOwnerless(get().orders, ownerId);
    const deliveryActions = giveOwnerless(get().deliveryActions, ownerId);
    set({ ...(orders && { orders }), ...(deliveryActions && { deliveryActions }) });
    if (orders) await writeQueue(orders);
    if (deliveryActions) await writeDeliveryActionsQueue(deliveryActions);
  },

  addOrder: async (order) => {
    // Без хозяина в очередь не кладём. Экран ставит заказ из onError, а при
    // 401 перехватчик (src/api.ts) к этому моменту уже обнулил вошедшего:
    // запись ложилась без ownerId, а такие shouldAutoSync считает старыми и
    // отдаёт первому же проходу — заказ агента А уходил под токеном
    // сменщика Б. Поэтому экран снимает хозяина ДО запроса и передаёт сам;
    // не передал и никто не вошёл — отказ (экран скажет «НЕ сохранён»).
    const ownerId = order.ownerId ?? currentUserId();
    if (ownerId == null) return false;
    // Reuse the key from the failed online attempt if one was already generated —
    // regenerating here would let a lost-response case (server created the order,
    // client saw a network error) submit as a genuinely new, duplicate order.
    const withKey = {
      ...order,
      ownerId,
      // Магазин мог уйти, пока экран заказа был открыт: заказ ляжет уже с настоящим id.
      input: { ...order.input, shopId: resolveShopId(order.input.shopId), idempotencyKey: order.input.idempotencyKey ?? uuidv4() },
      status: "pending" as const,
    };
    const orders = [...get().orders, withKey];
    set({ orders });
    // Результат записи на диск отдаётся вызывающему: заказ, оставшийся только
    // в памяти, не переживёт выгрузки приложения системой, и экран не должен
    // отчитываться об успехе.
    return writeQueue(orders);
  },

  addDeliveryAction: async (action) => {
    // То же правило, что у addOrder: хозяин снят экраном до запроса, без него — отказ.
    const ownerId = action.ownerId ?? currentUserId();
    if (ownerId == null) return false;
    const deliveryActions = [...get().deliveryActions, { ...action, ownerId, status: "pending" as const }];
    set({ deliveryActions });
    return writeDeliveryActionsQueue(deliveryActions);
  },

  syncDeliveryActions: async () => {
    if (get().syncingActions) return { synced: 0, failed: 0 };
    set({ syncingActions: true });

    try {
      const currentActions = get().deliveryActions;
      const userId = currentUserId();
      const pendingActions = currentActions.filter(a => shouldAutoSync(a, userId));

      if (pendingActions.length === 0) return { synced: 0, failed: 0 };

      const inFlight = new Set(pendingActions.map(a => a.id));
      const syncingActions = currentActions.map(a =>
        inFlight.has(a.id) ? { ...a, status: "syncing" as const } : a
      );
      set({ deliveryActions: syncingActions });
      await writeDeliveryActionsQueue(syncingActions);

      /*
        По одному и в порядке постановки, а не все разом.

        Разом — значит «выехал» и «доставлен» по одному заказу летели
        параллельно, и «доставлен» мог прийти на сервер первым и получить
        отказ. И при обрыве связи все двадцать запросов упирались в тайм-аут
        каждый по отдельности. Теперь: по createdAt, один за другим; первый
        же сетевой отказ останавливает проход — остальные ждут следующего,
        а не бьются в мёртвую сеть. Отказ по существу (заказ не ваш) не
        останавливает: за ним могут стоять исправные.
      */
      const ordered = [...pendingActions].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const results: PromiseSettledResult<unknown>[] = [];
      const skipped = new Set<string>();
      let networkDown = false;
      for (const entry of ordered) {
        // Вошедший — перед каждым запросом, а не раз на проход: см. syncAll.
        if (networkDown || currentUserId() !== userId) { skipped.add(entry.id); continue; }
        try {
          const value = await sendDeliveryAction(entry);
          results.push({ status: "fulfilled", value });
        } catch (reason) {
          results.push({ status: "rejected", reason });
          if (isRetryableError(reason)) networkDown = true;
        }
      }
      const pendingActionsInOrder = ordered.filter(a => !skipped.has(a.id));
      
      let synced = 0;
      let failed = 0;

      const finalActions = syncingActions.map(a => {
        if (a.synced) return a;
        // Не дошли до отправки (сеть упала раньше) — обратно в ожидание.
        if (skipped.has(a.id)) return { ...a, status: "pending" as const };
        const idx = pendingActionsInOrder.findIndex((p) => p.id === a.id);
        // Left out of this pass (already refused for good, or queued while it
        // ran) — leave it exactly as it is. Falling through here would mark an
        // entry synced that was never actually sent.
        if (idx === -1) return a;
        if (results[idx].status === "rejected") {
          failed++;
          return {
            ...a,
            status: "failed" as const,
            error: results[idx].reason instanceof Error
              ? errorText(results[idx].reason)
              : "Sync failed",
            retryable: isRetryableError(results[idx].reason),
          };
        }
        synced++;
        return { ...a, synced: true, status: "pending" as const };
      });

      // Смерживаем с тем, что появилось, пока шёл проход — так же, как в
      // syncAll.
      //
      // Проход держит запросы до таймаута в 15 секунд. За это время курьер на
      // следующей точке успевает отметить заказ доставленным с суммой
      // наличных: addDeliveryAction дописывает запись в стейт и на диск, а
      // здесь стейт и диск перезаписывались срезом, снятым ДО отправки, — и
      // новая отметка исчезала. Ни ошибки, ни красной строки: заказ снова
      // числился «В пути», а принятые наличные не попадали никуда.
      const latest = get().deliveryActions;
      const addedDuringSync = latest.filter(a => !finalActions.some(f => f.id === a.id));
      // Удалённое во время прохода не воскрешаем — см. пояснение в syncAll.
      const stillHere = new Set(latest.map(a => a.id));
      const kept = finalActions.filter(a => stillHere.has(a.id));
      const merged = [...kept, ...addedDuringSync];

      set({ deliveryActions: merged });
      await writeDeliveryActionsQueue(merged);
      return { synced, failed };
    } finally {
      set({ syncingActions: false });
    }
  },

  syncAll: async () => {
    if (get().syncingOrders) return { synced: 0, failed: 0 };
    set({ syncingOrders: true });

    try {
      // Capture snapshot at start — work only with this snapshot to avoid race conditions
      const snapshot = get().orders;
      const userId = currentUserId();
      // Заказ на магазин, которого сервер ещё не знает, ждёт: его отпустит
      // очередь магазинов, переписав id (remapShopId).
      const pendingOrders = snapshot.filter(o => shouldAutoSync(o, userId) && !isLocalShopId(o.input.shopId));

      if (pendingOrders.length === 0) return { synced: 0, failed: 0 };

      // Mark snapshot orders as syncing (don't re-read from store)
      const inFlight = new Set(pendingOrders.map(o => o.id));
      const syncingSnapshot = snapshot.map(o =>
        inFlight.has(o.id) ? { ...o, status: "syncing" as const } : o
      );
      // Merge with any new orders added after snapshot
      const currentOrders = get().orders;
      const newOrders = currentOrders.filter(o => !syncingSnapshot.some(s => s.id === o.id));
      const mergedForWrite = [...syncingSnapshot, ...newOrders];
      set({ orders: mergedForWrite });
      await writeQueue(mergedForWrite);

      // По одному, а не залпом: залп из очереди упирался в лимит запросов, и
      // часть заказов краснела «Слишком много запросов» без автоповтора.
      // После первого сетевого отказа остальные не пробуем — связи нет.
      const results: PromiseSettledResult<Awaited<ReturnType<typeof createOrder>>>[] = [];
      let networkDown: unknown = null;
      /*
        Кто вошёл — сверяется перед КАЖДЫМ запросом, а не раз на проход.

        Токен подставляется в момент запроса (src/api.ts), а запрос висит до
        таймаута. Агент А на слабой связи жмёт «Выйти», пока висит первый
        заказ, входит сменщик Б — и остальные заказы из среза А уходили
        токеном Б: сервер записывал их на Б. Сменился вошедший (или никого) —
        остаток не трогаем: он ждёт хозяина в прежнем виде, без ошибки.
      */
      const skipped = new Set<string>();
      for (const order of pendingOrders) {
        if (currentUserId() !== userId) { skipped.add(order.id); results.push({ status: "rejected", reason: null }); continue; }
        if (networkDown) { results.push({ status: "rejected", reason: networkDown }); continue; }
        try {
          results.push({ status: "fulfilled", value: await createOrder(order.input) });
        } catch (e) {
          results.push({ status: "rejected", reason: e });
          if (isRetryableError(e)) networkDown = e;
        }
      }

      // Сверка названной суммы с посчитанной сервером.
      //
      // Делается сразу после отправки: ниже записи помечаются отправленными, и
      // сообщить агенту нужно именно про те заказы, которые только что ушли.
      for (let i = 0; i < pendingOrders.length; i++) {
        const outcome = results[i];
        if (outcome.status !== "fulfilled") continue;
        const quoted = pendingOrders[i].quotedTotal;
        const actual = outcome.value?.total;
        if (quoted == null || actual == null) continue;
        // Копейки не в счёт: расхождение в округлении не повод тревожить
        // человека.
        if (Math.abs(actual - quoted) < 1) continue;
        const shop = pendingOrders[i].shopName;
        const was = Math.round(quoted).toLocaleString("ru");
        const now = Math.round(actual).toLocaleString("ru");
        notify.warning(tt(`${shop}: сумма изменилась — называли ${was}, к оплате ${now} сум. Цены поменялись, пока заказ ждал отправки.`,
          `${shop}: summa o'zgardi — aytilgani ${was}, to'lovga ${now} so'm. Buyurtma yuborishni kutganda narxlar o'zgardi.`));
      }

      let synced = 0;
      let failed = 0;

      // Build result map from snapshot only (not from current store)
      const resultMap = new Map<string, { status: "fulfilled" | "rejected"; reason?: unknown }>();
      for (let i = 0; i < pendingOrders.length; i++) {
        resultMap.set(pendingOrders[i].id, results[i]);
      }

      // Update only snapshot orders, preserve any new orders added during sync
      const finalSnapshot = syncingSnapshot.map(o => {
        const result = resultMap.get(o.id);
        if (!result) return o; // shouldn't happen
        if (skipped.has(o.id)) return { ...o, status: "pending" as const };
        if (result.status === "rejected") {
          failed++;
          return {
            ...o,
            status: "failed" as const,
            error: result.reason instanceof Error
              ? errorText(result.reason)
              : "Sync failed",
            retryable: isRetryableError(result.reason),
          };
        }
        synced++;
        return { ...o, synced: true, status: "pending" as const };
      });

      /**
       * Слияние с тем, что успело измениться за время прохода.
       *
       * Итог строится от среза, снятого В НАЧАЛЕ прохода, и раньше к нему
       * лишь ДОБАВЛялось появившееся, но никогда не вычиталось удалённое.
       * Проход по сети занимает до двух минут; если агент за это время
       * вычеркнул красную строку — а вычеркнуть можно только её, кнопка
       * показывается лишь при retryable === false, — она возвращалась и в
       * список, и на диск.
       *
       * Дубля заказа отсюда не выходит: такая запись исключена из
       * автоматической отправки, а при ручном повторе уходит с прежним
       * ключом идемпотентности, и сервер отдаёт уже созданный заказ. Но
       * вычеркнутое, возвращающееся само, читается как поломка — и человек
       * перестаёт верить кнопке.
       */
      const latestOrders = get().orders;
      const addedDuringSync = latestOrders.filter(o => !finalSnapshot.some(s => s.id === o.id));
      const latestById = new Map(latestOrders.map(o => [o.id, o]));
      // Не отправлявшиеся в этом проходе — в свежем виде: пока шёл проход,
      // очередь магазинов могла переписать им id магазина.
      const kept = finalSnapshot.filter(o => latestById.has(o.id)).map(o => (resultMap.has(o.id) ? o : latestById.get(o.id)!));
      const finalOrders = [...kept, ...addedDuringSync];

      set({ orders: finalOrders });
      await writeQueue(finalOrders);
      return { synced, failed };
    } finally {
      set({ syncingOrders: false });
    }
  },

  remove: async (id) => {
    const orders = get().orders.filter((o) => o.id !== id);
    set({ orders });
    await writeQueue(orders);
  },

  // Throw away an entry the server will never accept. Without this the agent
  // is stuck looking at a permanent red row with no way to act on it.
  discardDeliveryAction: async (id) => {
    // Убрать можно только своё — как и повторить (retryDeliveryAction). Заказ
    // переназначили с курьера А на Б: отметка А по нему видна Б на карточке,
    // и «Убрать» стирало работу А.
    const action = get().deliveryActions.find((a) => a.id === id);
    if (!action || !isOwnedBy(action, currentUserId())) return;
    const deliveryActions = get().deliveryActions.filter((a) => a.id !== id);
    set({ deliveryActions });
    await writeDeliveryActionsQueue(deliveryActions);
  },

  clear: async () => {
    const remaining = get().orders.filter((o) => !o.synced);
    set({ orders: remaining });
    await writeQueue(remaining);
  },

  retry: async (id) => {
    const order = get().orders.find((o) => o.id === id);
    if (!order || order.synced) return false;
    // Только своё и только при вошедшем: без токена запрос получит 401, чужое уйдёт под чужим.
    if (!isOwnedBy(order, currentUserId())) return false;
    // Магазин ещё не ушёл — заказу не с чем уходить (см. isLocalShopId).
    if (isLocalShopId(order.input.shopId)) return false;

    const updated = get().orders.map((o) =>
      o.id === id ? { ...o, status: "syncing" as const, error: undefined } : o
    );
    set({ orders: updated });
    await writeQueue(updated);

    try {
      await createOrder(order.input);
      const finalOrders = get().orders.map((o) =>
        o.id === id ? { ...o, synced: true, status: "pending" as const } : o
      );
      set({ orders: finalOrders });
      await writeQueue(finalOrders);
      return true;
    } catch (e) {
      const finalOrders = get().orders.map((o) =>
        o.id === id
          ? { ...o, status: "failed" as const, error: e instanceof Error ? errorText(e) : "Retry failed", retryable: isRetryableError(e) }
          : o
      );
      set({ orders: finalOrders });
      await writeQueue(finalOrders);
      return false;
    }
  },

  retryDeliveryAction: async (id) => {
    const action = get().deliveryActions.find((a) => a.id === id);
    if (!action || action.synced) return false;
    if (!isOwnedBy(action, currentUserId())) return false;

    const updated = get().deliveryActions.map((a) =>
      a.id === id ? { ...a, status: "syncing" as const, error: undefined } : a
    );
    set({ deliveryActions: updated });
    await writeDeliveryActionsQueue(updated);

    try {
      // Тот же путь, что у прохода: со временем отметки и ключом записи.
      await sendDeliveryAction(action);

      const final = get().deliveryActions.map((a) =>
        a.id === id ? { ...a, synced: true, status: "pending" as const } : a
      );
      set({ deliveryActions: final });
      await writeDeliveryActionsQueue(final);
      return true;
    } catch (e) {
      const final = get().deliveryActions.map((a) =>
        a.id === id
          ? { ...a, status: "failed" as const, error: e instanceof Error ? errorText(e) : "Retry failed", retryable: isRetryableError(e) }
          : a
      );
      set({ deliveryActions: final });
      await writeDeliveryActionsQueue(final);
      return false;
    }
  },

  remapShopId: async (localId, serverId) => {
    // Очередь заказов пишется ниже целиком: не прочитанная с диска, она
    // записалась бы пустой и стёрла заказы прошлого запуска.
    if (!get().loaded) await get().load();
    const pair: [number, number] = [localId, serverId];
    const shopIds = [...get().shopIds.filter(([l]) => l !== localId), pair].slice(-SHOP_IDS_KEEP);
    const orders = get().orders.map(o => (o.input.shopId === localId ? { ...o, input: { ...o.input, shopId: serverId } } : o));
    set({ shopIds, orders });
    try { await AsyncStorage.setItem(SHOP_IDS_KEY, JSON.stringify(shopIds)); } catch { /* пара нужна только черновику; заказы переписаны ниже */ }
    await writeQueue(orders);
  },
}));
