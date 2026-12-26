import axios from "axios";
import Constants from "expo-constants";
import { SecureStore } from "./storage";
import { PUSH_ADDRESS_KEY } from "./lib/push-address";
import { errorText } from "./lib/error-text";
import { currentLang, tt } from "./i18n";

export const API_BASE = (process.env.EXPO_PUBLIC_API_URL && process.env.EXPO_PUBLIC_API_URL.trim())
  ? process.env.EXPO_PUBLIC_API_URL
  : "https://www.warehouse-pro.uz";

/**
 * Версия сборки — в каждом запросе. По ней сервер считает, сколько телефонов
 * на какой сборке (client_requests_total): до этого «у агента не работает» не
 * привязывалось к версии, и обновились ли все — не знал никто.
 */
export const CLIENT_VERSION = `mobile/${Constants.expoConfig?.version ?? "dev"}`;

const api = axios.create({
  baseURL: `${API_BASE}/api/trpc`,
  timeout: 15_000,
  headers: { "Content-Type": "application/json", "x-client-version": CLIENT_VERSION },
});

api.interceptors.request.use(async (config) => {
  // Язык интерфейса — в каждом запросе: на нём сервер отвечает отказом и
  // помечает это data.lang (см. lib/error-text.ts). Берётся в момент запроса:
  // язык переключают без перезапуска. Старый сервер заголовок не читает.
  config.headers["x-lang"] = currentLang();
  let token: string | null;
  try {
    token = await SecureStore.getItemAsync("session_token");
  } catch {
    // Ключ не прочитался — у iPhone с погашенным экраном хранилище заперто. Без
    // ключа сервер ответил бы «не вошёл», и человека выбрасывало из приложения,
    // пока телефон лежал в кармане. Не отправляем: это как «нет связи».
    throw Object.assign(new Error("Network Error"), { config });
  }
  if (token) config.headers["Authorization"] = `Bearer ${token}`;
  return config;
});

/**
 * Отказано тому ключу, с которым человек сейчас вошёл?
 *
 * Запрос мог уйти со старым: пароль только что сменили, ключ продлили, человек
 * вошёл заново. Ответ на него не про нынешний вход, а выбрасывало из программы.
 */
async function isCurrentKeyRefused(config: { headers?: Record<string, unknown> } | undefined): Promise<boolean> {
  try {
    const token = await SecureStore.getItemAsync("session_token");
    return !token || config?.headers?.Authorization === `Bearer ${token}`;
  } catch {
    return false;
  }
}

/**
 * Отказ, который человек вызвал сам, а не «сессия кончилась».
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * Смена пароля с неверным текущим отдаёт 401 (api/user-router.ts бросает
 * UNAUTHORIZED, api/lib/errors.ts переводит его в этот код). Перехватчик
 * реагировал на ЛЮБОЙ 401: стирал токен, обнулял сессию и чистил кэши
 * пользователя.
 *
 * Итог в поле: агент открывает «Профиль», меняет пароль, ошибается в текущем
 * на одну букву — и его выбрасывает на экран входа, с недописанным заказом
 * на руках.
 *
 * Показать «неверный пароль» приложение не успевает: AuthGate уводит на вход
 * раньше, чем обработчик ошибки дорисует сообщение.
 *
 * ── Почему проверка по адресу ───────────────────────────────────────────────
 *
 * Отличить «пароль не подошёл» от «сессия истекла» на стороне клиента больше
 * не по чему: код один и тот же, а текст сообщения зависит от сервера и
 * языка. Адрес процедуры — единственный устойчивый признак, и он уже есть в
 * перехватчике (err.config.url).
 *
 * Список намеренно короткий: сюда попадает только то, где 401 означает
 * «человек ввёл не то», а не «пусти меня обратно».
 */
function isSelfInflicted401(url: unknown): boolean {
  const path = String(url ?? "");
  return path.includes("user.changePassword");
}

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const status = err?.response?.status;
    const url = err?.config?.url;
    const data = err?.response?.data;
    if (__DEV__) console.error(`[tRPC ERROR] ${status} ${url}`, typeof data === "object" ? JSON.stringify(data)?.slice(0, 1000) : data);
    // Extract actual tRPC error message for the caller
    const trpcMsg = data?.error?.json?.message;
    const trpcData = data?.error?.json?.data;
    if (trpcMsg && err instanceof Error) {
      (err as Error & { trpcMessage?: string; trpcData?: unknown }).trpcMessage = trpcMsg;
      (err as Error & { trpcMessage?: string; trpcData?: unknown }).trpcData = trpcData;
    }
    if (status === 401 && !isSelfInflicted401(url) && (await isCurrentKeyRefused(err?.config))) {
      await SecureStore.deleteItemAsync("session_token").catch(() => {});
      // Фоновый GPS останавливается здесь же, а не только в logout():
      // см. endSessionLocally в store/auth.ts.
      {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { stopTrackingOnSignOut } = require("./store/auth");
        await stopTrackingOnSignOut?.().catch?.(() => {});
      }
      // Clearing the token alone isn't enough — without this, the auth
      // store still thinks the user is logged in (isAuthenticated stays
      // true) until the next manual hydrate(), so the UI silently shows
      // stale screens that fail to load instead of the login screen.
      // Required lazily (not as a top-level import) — auth.ts imports
      // from this file, so a top-level import here would be circular.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { useAuthStore, clearUserScopedCaches } = require("./store/auth");
      const email = useAuthStore.getState().user?.email;
      useAuthStore.setState({ user: null, isAuthenticated: false, ...(email ? { ended: { email } } : null) });
      // Сессия кончилась, а кэши предыдущего пользователя оставались на
      // диске: logout() здесь не вызывается, и его очистка не срабатывала.
      // Работа человека — очереди, буфер GPS, черновики — не трогается: она
      // помечена автором и ждёт его возвращения, чужому не видна.
      await clearUserScopedCaches?.().catch(() => {});
    }
    return Promise.reject(err);
  }
);

// tRPC v11 response envelope: { result: { data: { json: <payload>, meta: {...} } } }
// Batch mode wraps in array: [{ result: { data: { json: <payload>, meta: {...} } } }]
// Superjson serializes as {json: <data>, meta: {values: {...}}} for each level.
interface TrpcEnvelope {
  result?: { data?: { json?: unknown; meta?: unknown } | unknown; error?: { message?: string; data?: { code?: string; message?: string } } };
}
function unwrap<T>(resData: unknown): T {
  // Handle batch response (array)
  if (Array.isArray(resData) && resData.length > 0) {
    resData = resData[0];
  }

  /*
    Говорил не наш сервер: страница входа в чужой Wi-Fi, заглушка шлюза. Она
    приходит с кодом 200 и считалась ответом: вместо списка заказов — текст, а
    заказ из очереди — принятым, и с телефона он стирался. Это «нет связи»:
    запись подождёт и уйдёт сама.
  */
  if (typeof resData !== "object" || resData === null) throw new Error("Network Error");

  // Check for tRPC error envelope
  const envelope = resData as TrpcEnvelope | undefined;
  if (envelope?.result && "error" in envelope.result) {
    const err = (envelope.result as { error: { message?: string; data?: { code?: string; message?: string } } }).error;
    const msg = err?.data?.message ?? err?.message ?? "Unknown API error";
    throw new Error(msg);
  }

  // Navigate tRPC + superjson envelope: result.data.json
  const resultData = envelope?.result?.data;
  if (resultData !== undefined && resultData !== null && typeof resultData === "object" && "json" in (resultData as Record<string, unknown>)) {
    const jsonPayload = (resultData as { json: unknown }).json;
    /**
     * null — законный ответ, а не сбой.
     *
     * Раньше здесь бросало исключение на любом null, и это ломало ровно те
     * места, где сервер отвечает «ничего не найдено»: ProductService на
     * ненайденном штрих-коде возвращает null, экран сканера ловил исключение
     * и показывал «Ошибка. Не удалось найти товар». Ветка с честным «Товар не
     * найден» рядом была недостижима: настоящее отсутствие товара показывали
     * как поломку, и агент шёл искать неисправность там, где её нет.
     *
     * Ключ json в ответе есть — значит сервер именно ответил, и ответил
     * пустотой. Отсутствие самого ключа разобрано ниже, как и было.
     */
    if (jsonPayload === undefined) {
      throw new Error("Unexpected API response: empty json payload");
    }
    return jsonPayload as T;
  }

  // Fallback: result.data is the payload directly (non-superjson)
  if (resultData !== undefined && resultData !== null) {
    return resultData as T;
  }

  // Last fallback: the raw response is the payload
  return resData as T;
}

async function trpcQuery<T>(procedure: string, input?: unknown): Promise<T> {
  // tRPC v11 non-batch format: GET /{procedure}?input={"json": ...}
  if (input !== undefined) {
    const encoded = encodeURIComponent(JSON.stringify({ json: input }));
    if (__DEV__) console.log(`[tRPC GET] ${procedure}`, input);
    const res = await api.get(`/${procedure}?input=${encoded}`);
    if (__DEV__) console.log(`[tRPC GET ${procedure}] status=${res.status}`, JSON.stringify(res.data)?.slice(0, 300));
    return unwrap<T>(res.data);
  }
  if (__DEV__) console.log(`[tRPC GET] ${procedure} (no input)`);
  const res = await api.get(`/${procedure}`);
  if (__DEV__) console.log(`[tRPC GET ${procedure}] status=${res.status}`, JSON.stringify(res.data)?.slice(0, 300));
  return unwrap<T>(res.data);
}

async function trpcMutation<T>(
  procedure: string,
  input: unknown,
  opts?: { timeout?: number }
): Promise<T> {
  // tRPC v11 non-batch format: body is {"json": input}
  if (__DEV__) console.log(`[tRPC POST] ${procedure}`, input);
  try {
    const res = await api.post(`/${procedure}`, { json: input }, opts);
    if (__DEV__) console.log(`[tRPC POST ${procedure}] status=${res.status}`, JSON.stringify(res.data)?.slice(0, 300));
    return unwrap<T>(res.data);
  } catch (err: unknown) {
    const e = err as Error & { trpcMessage?: string; trpcData?: unknown; response?: unknown };
    if (e.trpcMessage) {
      // Swap in the human-readable tRPC message, but mark that this came back
      // as a tRPC error envelope — meaning the server received the request and
      // deliberately refused it. The offline queue needs that distinction and
      // can't get it from the HTTP status: most of the API rejects with a plain
      // `throw new Error(...)`, which tRPC maps to 500, so status alone makes
      // "этот магазин удалён" indistinguishable from a server restart.
      //
      // Текст — через errorText: middleware отказывает по-английски
      // («Insufficient permissions»), а экраны показывают e.message как есть.
      // Русские слова сервера проходят без изменений.
      const wrapped = new Error(errorText(e)) as Error & {
        response?: unknown;
        trpcData?: unknown;
        serverRejected?: boolean;
        forHumans?: boolean;
      };
      wrapped.response = e.response;
      // По data.failure очередь отличает минутный сбой сервера от отказа.
      wrapped.trpcData = e.trpcData;
      wrapped.serverRejected = true;
      wrapped.forHumans = true;
      throw wrapped;
    }
    throw err;
  }
}

// ──────────────────────────────────────
// Типы
// ──────────────────────────────────────

export interface User {
  id: number;
  name: string;
  email: string;
  avatar?: string | null;
  role: "agent" | "operator" | "supervisor" | "ceo" | "merchandiser" | "courier" | "superadmin";
  tenant: { id: number; name: string; slug: string };
}

export interface Shop {
  id: number;
  name: string;
  ownerName?: string;
  phone?: string;
  address?: string;
  city?: string;
  district?: string;
  debt?: string;
  status?: string;
  photoUrl?: string;
  notes?: string;
  gpsLat?: string;
  gpsLng?: string;
  territoryId?: number | null;
  territoryName?: string | null;
  /** За кем закреплён. Называет только список магазинов. */
  agentId?: number | null;
}

export interface CreateShopInput {
  name: string;
  ownerName?: string;
  phone?: string;
  address?: string;
  city?: string;
  district?: string;
  photoUrl?: string;
  gpsLat?: string;
  gpsLng?: string;
  territoryId?: number;
  notes?: string;
  /**
   * Метка попытки. Одна и та же для всех повторов одного магазина.
   *
   * Сервер по ней узнаёт повтор и возвращает уже созданный магазин вместо
   * второго. Генерировать её нужно один раз на экран, а не на запрос — иначе
   * повтор придёт с новым ключом и создаст дубликат, ровно как раньше.
   */
  idempotencyKey?: string;
}

/*
  Почему визит прошёл без заказа — коды и подписи в src/lib/no-order-reason.ts
  (копия контракта веба). Здесь код повторён буквально: сверка с роутером веба
  (scripts/mobile-contract.mjs) читает этот файл текстом, без импортов.
*/
export type NoOrderReason = "closed" | "no_money" | "has_stock" | "competitor" | "no_owner" | "other";

/** Причина, выбранная агентом при закрытии визита без заказа. noOrderNote — только для «Другое». */
export interface NoOrderChoice {
  noOrderReason: NoOrderReason;
  noOrderNote?: string;
}

export interface Plan {
  id: number;
  planDate: string;
  status: "planned" | "visited" | "skipped";
  photoUrl?: string;
  /*
    Когда визит отметили.

    Строка маршрута показывает время рядом со снимком: «Посещён · 11:42».
    Без него в списке видно только, что визит закрыт, — а супервайзеру важно,
    в котором часу, чтобы сверить с порядком точек.
  */
  visitedAt?: string | null;
  notes?: string;
  shopId?: number;
  shopName?: string;
  shopAddress?: string;
  shopDebt?: string;
  shopCity?: string;
  /*
    Как доехать и позвонить. undefined — сервер старее этих полей: тогда их
    берут из списка магазинов (hooks/useShopFacts); null — у магазина их нет.
  */
  shopPhone?: string | null;
  shopGpsLat?: string | null;
  shopGpsLng?: string | null;
  shopPhotoUrl?: string | null;
  agentName?: string;
  agentId?: number;
  /**
   * У агента есть заказ этому магазину в день плана (правило сервера —
   * visitHasOrderSql). Нет заказа — закрыть визит можно только с причиной.
   */
  hasOrder?: boolean;
  /** Причина «без заказа», записанная при отметке; null — заказ был или причины не присылали. */
  noOrderReason?: NoOrderReason | null;
  noOrderNote?: string | null;
}

export interface AgentKpis {
  todayOrders: number;
  todayRevenue: number;
  assignedShops: number;
}

export interface SupervisorKpis {
  todayOrders: number;
  todayRevenue: number;
  activeAgents: number;
  onlineAgents: number;
  pendingPlans: number;
}

// Premium dashboard types (matching web Dashboard.tsx)
export interface DashboardKpis {
  todayOrders: number;
  todayRevenue: number;
  activeAgents: number;
  totalStock: number;
  customerDebt: number;
  /** Доля прибыли за 90 дней, %. Показывать только директору. */
  grossMargin: number;
  yesterdayOrders: number;
  yesterdayRevenue: number;
  deliveredToday: number;
  /** Назначены или уже едут, но ещё не довезены. */
  deliveryPending: number;
}

export interface TrendPoint {
  date: string;
  orderCount: number;
  revenue: string;
}

export interface StatusBreakdown {
  status: string;
  count: number;
}

export interface ActivityOrder {
  id: number;
  orderNumber: string;
  status: string;
  total: string;
  createdAt: string;
  shopName: string | null;
  agentName: string | null;
}

export interface SmartAlert {
  /** low_stock, pending_orders, high_debt, expired_stock… — у старого сервера пусто. */
  type?: string;
  severity: "info" | "warning" | "danger";
  title: string;
  message: string;
  /** Сколько товаров заканчивается и первые из них. Пусто у прежнего сервера: там по строке на товар. */
  count?: number;
  names?: string[];
}

export interface Product {
  id: number;
  name: string;
  code?: string;
  /** Штрих-код поставщика — по нему сканер в корзине находит товар без сети. */
  barcode?: string | null;
  category?: string;
  /** Цена при количестве 1. С shopId — цена магазина; цена строки заказа — linePrice. */
  unitPrice: string;
  /**
   * Ступени прайс-листа магазина («от 10 — 8500») — только когда запрошен
   * shopId и у товара есть ступень выше одной штуки, иначе null. Необязательное:
   * сервер до ступеней поля не присылает, и тогда цена строки — unitPrice.
   */
  // Тип вписан здесь, а не импортом PriceTier: сверка с сервером
  // (server/scripts/mobile-contract.mjs) читает этот файл текстом, без импортов.
  tiers?: Array<{ minQuantity: string | number; price: string; priority: number }> | null;
  available: string | null;
  unit?: string;
  photoUrl?: string | null;
  /** Ниже — то, что product.listAll отдаёт для карточки товара; DECIMAL приходит строкой. */
  packSize?: string | number | null;
  packLabel?: string | null;
  unitWeight?: string | number | null;
  description?: string | null;
  /** Цена карточки до прайс-листа и уценки — то, что зачёркивают рядом с ценой уценки. */
  basePrice?: string;
  /**
   * Уценка по сроку — «продать первым» (сервер: services/markdown.ts, веб #157).
   * unitPrice и ступени сервер уже срезал по её цене; здесь — что сказать
   * агенту: цена уценки и последний день «ГГГГ-ММ-ДД». Нет уценки — null;
   * сервер до уценок поля не присылает вовсе. Тип вписан, а не импортом
   * Markdown из lib/sell-first: сверка с сервером читает этот файл текстом.
   */
  markdown?: { price: string; endsOn: string } | null;
}

export interface OrderItem {
  productId: number;
  quantity: number;
  unitPrice: number;
  discount?: number;
}

export interface CreateOrderInput {
  shopId: number;
  items: OrderItem[];
  notes?: string;
  discount?: number;
  paymentMethod?: "cash" | "card" | "transfer" | "debt";
  idempotencyKey?: string;
  /*
    Когда обещали привезти — ISO с поясом.

    Ставит агент, стоя в магазине: это он говорит срок вслух. Не назвал —
    поля нет, и это законно: «не обещали» и «обещали на сегодня» разные
    вещи, а подставленный срок был бы его обещанием, которого он не давал.
  */
  promisedDeliveryAt?: string;
  /** За кем числится продажа. Назначает офис; нет — за тем, кто оформил. */
  agentId?: number;
  /** Когда заказ набран на телефоне: ушедший утром вечерний заказ остаётся вечерним. */
  recordedAt?: string;
}

/** Ответ на заказ. total сверяют с суммой, названной магазину; held — ждёт офиса, holdReason — почему. */
export interface CreatedOrder {
  id: number;
  orderNumber?: string;
  total?: number;
  held?: boolean;
  holdReason?: string | null;
}

export interface Order {
  id: number;
  orderNumber: string;
  shopId?: number;
  shopName?: string;
  total: string;
  status: "new" | "processing" | "shipped" | "pending" | "delivered" | "cancelled" | "returned";
  createdAt: string;
}

export interface OrderDetail extends Order {
  /** Уже заплачено по заказу (предоплата). Старый сервер поля не присылает. */
  paidTotal?: string;
  /** На сколько магазин вернул товара по этому заказу. Нет поля — старый сервер: «осталось» по нему не посчитать. */
  returnedTotal?: string;
  paymentMethod?: string | null;
  /** Почему заказ ждёт офиса (status = pending): «скидка 12 % выше порога 10 %». Сервер отдаёт всегда. */
  holdReason?: string | null;
  items: Array<{
    id: number;
    /*
      Товар позиции. Сервер его отдавал всегда (services/order.ts: getById), а
      в типе его не было — и добавить строку в заказ с телефона было нечем:
      сервер различает правку позиции (itemId) и вставку новой (productId).
    */
    productId: number;
    productName: string;
    productCode?: string;
    /** Decimal-колонки приходят строками («2.00»), как и total у заказа. */
    quantity: string;
    unitPrice: string;
    subtotal: string;
    unit?: string;
    deliveredQuantity?: string | null;
    returnReason?: string | null;
    photoUrl?: string | null;
  }>;
  notes?: string;
  /** Сумма скидки деньгами, строкой — как и total; процент считается на экране. */
  discount?: string;
  subtotal: string;
  shop?: { id: number; name: string; address?: string; city?: string; phone?: string; debt?: string; ownerName?: string; photoUrl?: string | null; gpsLat?: string | null; gpsLng?: string | null } | null;
  /** Прайс-лист заказа; есть — новую строку сервер оценивает только по нему. */
  priceListId?: number | null;
  agent?: { id: number; name: string; phone?: string | null } | null;
  courier?: { id: number; name: string } | null;
  deliveryResult?: string | null;
  deliveryNotes?: string | null;
  /** Магазин открыл накладную по ссылке и не согласился с доставкой. */
  shopDisputedAt?: string | null;
  shopDisputeNote?: string | null;
  /** Обещанный срок или null, если срок магазину не называли. */
  promisedDeliveryAt?: string | null;
  /** Когда довезли — чтобы отличить «вовремя» от «позже обещанного». */
  deliveredAt?: string | null;
  /** Заказ набран без связи и дошёл позже — когда дошёл. Обычный заказ поля не несёт. */
  receivedAt?: string | null;
  /** Возили и не довезли: последнее первым. */
  deliveryFailures?: Array<{ id: number; at: string; reason?: string | null; courierName?: string | null }>;
}

// ──────────────────────────────────────
// API методы
// ──────────────────────────────────────

/**
 * Один адрес заведён в нескольких организациях, и пароль подошёл сразу к
 * нескольким. Сервер не выбирает за человека — данные в этих организациях
 * разные — а называет их и ждёт повторного запроса с tenantId.
 */
/** Пароль подошёл, но у человека включён второй фактор: нужен код из приложения. */
export class TotpCodeRequired extends Error {
  constructor(message: string) { super(message); this.name = "TotpCodeRequired"; }
}

export class TenantChoiceRequired extends Error {
  readonly organizations: Array<{ tenantId: number; name: string }>;
  constructor(message: string, organizations: Array<{ tenantId: number; name: string }>) {
    super(message);
    this.name = "TenantChoiceRequired";
    this.organizations = organizations;
  }
}

export async function login(
  email: string,
  password: string,
  tenantId?: number,
  code?: string,
): Promise<{ user: User; token: string }> {
  let res;
  try {
    res = await axios.post(
      `${API_BASE}/api/login`,
      { email, password, ...(tenantId === undefined ? {} : { tenantId }), ...(code ? { code } : {}) },
      {
        timeout: 15_000,
        // Отказ входа — на языке интерфейса; язык ответа сервер называет
        // заголовком Content-Language.
        headers: { "Content-Type": "application/json", "x-lang": currentLang() }
      }
    );
  } catch (e) {
    const response = axios.isAxiosError(e) ? e.response : undefined;
    const data = response?.data as { code?: string; error?: string; organizations?: Array<{ tenantId: number; name: string }> } | undefined;
    if (response?.status === 409 && data?.code === "TENANT_REQUIRED") {
      throw new TenantChoiceRequired(
        data.error ?? tt("Выберите организацию", "Tashkilotni tanlang"),
        data.organizations ?? [],
      );
    }
    if (response?.status === 401 && data?.code === "TOTP_REQUIRED") {
      throw new TotpCodeRequired(data.error ?? tt("Введите код из приложения", "Ilovadagi kodni kiriting"));
    }
    throw e;
  }

  const payload = res.data as { token: string; user: User; success: boolean };

  if (payload?.token) {
    await SecureStore.setItemAsync("session_token", payload.token);
  }

  return payload;
}

export async function logout(): Promise<void> {
  const token = await SecureStore.getItemAsync("session_token").catch(() => null);
  const pushToken = await SecureStore.getItemAsync(PUSH_ADDRESS_KEY).catch(() => null);
  await SecureStore.deleteItemAsync("session_token").catch(() => {});
  await SecureStore.deleteItemAsync(PUSH_ADDRESS_KEY).catch(() => {});
  // Ключ гасится и на сервере, иначе он живёт ещё месяц — у того, кто его
  // скопировал. С ним уходит адрес уведомлений: снимали его отдельной просьбой
  // уже после выхода, без ключа, — и телефон продолжал показывать на экране
  // блокировки заказы вышедшего. Ответа не ждём: выйти можно и без связи.
  if (token) void axios.post(`${API_BASE}/api/logout`, pushToken ? { pushToken } : {}, { timeout: 5_000, headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
}

interface MeResponse extends Omit<User, "tenant"> {
  tenantId?: number;
  tenant?: { id?: number; name?: string; slug?: string };
}

export async function getMe(): Promise<User> {
  const res = await trpcQuery<MeResponse>("auth.me");
  // auth.me returns the full user object from ctx.user
  // It may have tenantId (flat) or tenant (nested) depending on Drizzle serialization
  const tenantId = res.tenantId ?? res.tenant?.id;
  const tenantName = res.tenant?.name ?? "";
  const tenantSlug = res.tenant?.slug ?? "";
  return {
    id: res.id,
    name: res.name,
    email: res.email,
    avatar: res.avatar,
    role: res.role as User["role"],
    tenant: { id: tenantId ?? 0, name: tenantName, slug: tenantSlug },
  };
}

export async function getMyShops(): Promise<Shop[]> {
  return trpcQuery<Shop[]>("agent.myShops");
}

export async function getAvailableShops(): Promise<Shop[]> {
  return trpcQuery<Shop[]>("agent.availableShops");
}

/**
 * Своё время ожидания, а не общие 15 секунд.
 *
 * Когда S3 не настроен, фотография магазина едет прямо в теле этого запроса
 * base64-строкой в сотни килобайт — столько же, сколько занимает загрузка
 * снимка, для которой рядом стоит 120 секунд с пометкой «на сельском 3G это
 * минута и больше». Под общим лимитом запрос обрывался раньше, чем сервер
 * успевал ответить, хотя магазин уже был создан: агент видел ошибку и нажимал
 * «Создать» второй раз. Ключ идемпотентности делает такой повтор безвредным,
 * но лишний обрыв всё равно незачем.
 */
const SHOP_CREATE_TIMEOUT_MS = 120_000;

export async function createShop(input: CreateShopInput): Promise<{ id: number; idempotent?: boolean }> {
  return trpcMutation<{ id: number; idempotent?: boolean }>("agent.createShop", input, { timeout: SHOP_CREATE_TIMEOUT_MS });
}

export async function getPlans(agentId?: number, date?: string): Promise<Plan[]> {
  return trpcQuery<Plan[]>("agent.getPlans", { agentId, date });
}

/**
 * recordedAt — когда отметка сделана на телефоне. Шлёт только очередь: визит,
 * отмеченный утром без связи и ушедший вечером, в журнале стоит утром, а не
 * «18:40» вместе со всеми остальными. Онлайн-путь ничего не шлёт — «сейчас».
 */
export async function updatePlanStatus(
  planId: number,
  status: Plan["status"],
  recordedAt?: string,
  /** Почему без заказа. Не передана — сервер сохранённую причину не трогает. */
  choice?: NoOrderChoice,
): Promise<void> {
  await trpcMutation("agent.updatePlanStatus", { planId, status, recordedAt, ...choice });
}

export async function saveLocation(
  lat: number,
  lng: number,
  accuracy?: number,
  batteryLevel?: number,
  /**
   * Когда точка снята. Передаётся у точек из буфера — тех, что ждали связи.
   *
   * Без него сервер ставил время получения, и на карте супервайзера агент весь
   * день «стоял» на месте последней связи, а вечером мгновенно проезжал
   * маршрут. Проверку геозоны это не ослабляет: сервер по-прежнему считает по
   * времени получения, а это значение служит для показа.
   */
  recordedAt?: string,
  /**
   * Система пометила координаты как подменённые (Android: приложение
   * «фиктивное местоположение»). Единственный признак фрода, который не
   * бывает случайным, — сервер считает по нему; отсутствие GPS фродом
   * не считается.
   */
  mocked?: boolean,
): Promise<void> {
  await trpcMutation("agent.saveLocation", {
    lat: String(lat),
    lng: String(lng),
    accuracy: accuracy !== undefined ? String(accuracy) : undefined,
    batteryLevel,
    recordedAt,
    mocked: mocked === true ? true : undefined,
  });
}

/**
 * Накопленные точки — пачкой, до двухсот за раз.
 *
 * sentAt — который час на телефоне: по нему сервер видит сбитые часы и
 * поправляет время точек. Раньше у телефона, спешащего на десять минут, день
 * без связи ложился на карту одной секундой.
 */
export async function saveLocations(
  points: readonly { lat: number; lng: number; accuracy?: number; batteryLevel?: number; recordedAt?: string; mocked?: boolean }[],
): Promise<void> {
  await trpcMutation("agent.saveLocations", {
    points: points.map(p => ({
      lat: String(p.lat),
      lng: String(p.lng),
      accuracy: p.accuracy !== undefined ? String(p.accuracy) : undefined,
      batteryLevel: p.batteryLevel,
      recordedAt: p.recordedAt,
      mocked: p.mocked === true ? true : undefined,
    })),
    sentAt: new Date().toISOString(),
  });
}

// ── Visit Photo Proof ────────────────────────────────────────────────────────
export async function saveVisitPhoto(
  planId: number,
  photoUrl: string,
  notes?: string,
  recordedAt?: string,
  /** Почему без заказа — как у updatePlanStatus. */
  choice?: NoOrderChoice,
): Promise<void> {
  await trpcMutation("agent.saveVisitPhoto", { planId, photoUrl, notes, recordedAt, ...choice });
}

// ── Светофор магазина ───────────────────────────────────────────────────────
/*
  Можно ли грузить магазину — цвет, причины кодами и цифры. Считает сервер
  (shop.light / shop.lights), правила и фразы — src/lib/shop-light.ts (копия
  контракта веба). Виды повторены здесь буквально по той же причине, что
  NoOrderReason: сверка с роутером читает этот файл текстом.
*/
export type ShopLightColor = "red" | "yellow" | "green";

export type ShopLightReason =
  | { code: "overdue"; amount: number; oldestDays: number }
  | { code: "over_limit"; debt: number; limit: number }
  | { code: "near_limit"; debt: number; limit: number; pct: number }
  | { code: "long_pause"; daysSince: number; usualDays: number };

export interface ShopLight {
  shopId: number;
  color: ShopLightColor;
  reasons: ShopLightReason[];
  debt: number;
  overdue: number;
  oldestOverdueDays: number;
  graceDays: number;
  /** У организации включена «стоп отгрузки»: новый заказ встанет на проверку офиса. */
  holdsOrders: boolean;
  creditLimit: number | null;
  avgCheck: number | null;
  avgCheckOrders: number;
  daysSinceOrder: number | null;
  usualIntervalDays: number | null;
  lastNoOrder: { reason: string; note: string | null; date: string } | null;
}

/** Светофор одного магазина — для карточки. null — магазин чужой или его нет. */
export async function getShopLight(shopId: number): Promise<ShopLight | null> {
  return trpcQuery<ShopLight | null>("shop.light", { shopId });
}

/** Светофоры списка — одним запросом (до 500 магазинов). Чужих в ответе нет. */
export async function getShopLights(shopIds: number[]): Promise<ShopLight[]> {
  return trpcQuery<ShopLight[]>("shop.lights", { shopIds });
}

// ── Barcode Lookup ───────────────────────────────────────────────────────────
export async function findByBarcode(barcode: string): Promise<{
  id: number; code: string; name: string; unitPrice: string; unit: string; available: string | null;
} | null> {
  return trpcQuery("product.findByBarcode", { barcode });
}

// ── Supervisor: agent location tracking ──────────────────────────────────────
export interface AgentLocation {
  id: number;
  agentId: number;
  agentName?: string;
  lat: string;
  lng: string;
  accuracy?: string;
  batteryLevel?: number;
  createdAt: string;
  /**
   * Когда человек был в этой точке. createdAt — когда её приняли: точки, что
   * копились без связи, приходят пачкой и все выглядели бы «только что».
   */
  at?: string;
  /** Система телефона пометила координаты подменёнными. */
  mocked?: boolean;
}

export async function getAgentLocations(): Promise<AgentLocation[]> {
  return trpcQuery<AgentLocation[]>("agent.getLocations");
}

// ── Supervisor: create a visit plan for an agent ─────────────────────────────
export async function createPlan(input: {
  agentId: number;
  shopId: number;
  planDate: string;
  notes?: string;
}): Promise<{ id: number }> {
  return trpcMutation<{ id: number }>("agent.createPlan", input);
}

/**
 * Assign a whole territory in one call.
 *
 * The plan screen used to loop createPlan, one request per shop. A district of
 * forty shops meant forty mutations back to back: the first already-planned
 * shop threw and aborted the loop halfway, and the burst ate the mutation
 * budget so the next territory of the shift would not go through at all.
 *
 * Already-planned shops come back as `skipped` rather than as an error —
 * assigning a territory where some points are already scheduled is a normal
 * thing to do, not a mistake to report.
 */
export async function createPlans(input: {
  agentId: number;
  shopIds: number[];
  planDate: string;
  notes?: string;
}): Promise<{ created: number; skipped: number; notFound: number; /** Магазин в архиве: визит туда не ставится. */ closed?: number }> {
  return trpcMutation("agent.createPlans", input);
}

/** Другой день и/или другой сотрудник. Едут только запланированные с сегодняшнего дня; там уже стоит такой же — skipped. */
export async function movePlans(input: { planIds: number[]; agentId?: number; planDate?: string }): Promise<{ moved: number; skipped: number }> {
  return trpcMutation("agent.movePlans", input);
}

/** Снять назначенное по ошибке; отмеченные и прошедшие остаются (kept). */
export async function removePlans(planIds: number[]): Promise<{ removed: number; kept: number }> {
  return trpcMutation("agent.removePlans", { planIds });
}

/** Кому назначают визиты. Роль нет у прежнего сервера: там были одни агенты. */
export interface Visitor { id: number; name: string; role?: string }

export async function getVisitors(): Promise<Visitor[]> {
  try {
    return await trpcQuery<Visitor[]>("agent.listVisitors");
  } catch (e) {
    if ((e as { response?: { status?: number } }).response?.status !== 404) throw e;
    return getAgentsList();
  }
}

// ── Supervisor: list agents (for the "assign plan" picker) ──────────────────
export interface AgentSummary {
  id: number;
  name: string;
}

export async function getAgentsList(): Promise<AgentSummary[]> {
  return trpcQuery<AgentSummary[]>("agent.listAgents");
}

// ── Supervisor: list all shops in the tenant (for the "assign plan" picker) ──
export interface ShopSummary {
  id: number;
  name: string;
  city?: string | null;
  district?: string | null;
  address?: string | null;
  territoryName?: string | null;
}

export async function getAllShops(): Promise<ShopSummary[]> {
  return trpcQuery<ShopSummary[]>("agent.listShopsForPlan");
}

export async function getAgentDashboard(): Promise<AgentKpis> {
  return trpcQuery<AgentKpis>("dashboard.agentDashboard");
}

export async function getSupervisorDashboard(): Promise<SupervisorKpis> {
  return trpcQuery<SupervisorKpis>("dashboard.supervisorDashboard");
}

export async function getRevenueTrend(days: number = 7): Promise<number[]> {
  return trpcQuery<number[]>("dashboard.revenueTrend", { days });
}

// Premium dashboard APIs
export async function getDashboardKpis(): Promise<DashboardKpis> {
  return trpcQuery<DashboardKpis>("dashboard.kpis");
}

export async function getDashboardTrends(range: "7d" | "30d" | "month" = "7d"): Promise<TrendPoint[]> {
  return trpcQuery<TrendPoint[]>("dashboard.trends", { range });
}

export async function getDashboardStatusBreakdown(): Promise<StatusBreakdown[]> {
  return trpcQuery<StatusBreakdown[]>("dashboard.statusBreakdown");
}

export async function getDashboardActivity(): Promise<ActivityOrder[]> {
  return trpcQuery<ActivityOrder[]>("dashboard.activity");
}

/** Подсказки дня; без языка сервер отвечает по-русски и узбекскому экрану. */
export async function getSmartAlerts(lang: "ru" | "uz" = "ru"): Promise<SmartAlert[]> {
  return trpcQuery<SmartAlert[]>("notification.smartAlerts", { lang });
}

/* ── Уведомления ───────────────────────────────────────────────────────────
   Толчок на телефон — это только сигнал: пропустил его, и узнать было
   неоткуда. Список отвечает на «что мне приходило», а сервер и так хранит
   прочитанное месяц, непрочитанное три.
   ────────────────────────────────────────────────────────────────────────── */
export type NotificationType = "order" | "payment" | "stock" | "system";

export interface AppNotification {
  id: number;
  type: NotificationType;
  title: string;
  message: string | null;
  titleUz?: string | null;
  messageUz?: string | null;
  isRead: boolean;
  /** Куда вело уведомление в вебе — на телефоне разбирается отдельно. */
  link: string | null;
  createdAt: string;
}

export async function getNotifications(opts?: { unreadOnly?: boolean; cursor?: number; limit?: number }): Promise<{ items: AppNotification[]; hasMore: boolean }> {
  return trpcQuery<{ items: AppNotification[]; hasMore: boolean }>("notification.list", {
    unreadOnly: opts?.unreadOnly,
    cursor: opts?.cursor,
    limit: opts?.limit ?? 30,
  });
}

export async function getNotificationCounts(): Promise<{ unread: number; byType: Record<NotificationType, number> }> {
  return trpcQuery<{ unread: number; byType: Record<NotificationType, number> }>("notification.counts");
}

/* ── Объявления платформы ──────────────────────────────────────────────────
   Пишет владелец платформы в консоли (веб #154): «в субботу ночью
   обновление», «появилась новая накладная». Сервер (services/announcements.ts)
   отдаёт только адресованные организации, начавшиеся, не истёкшие и не
   закрытые этим человеком — срок и адресат решаются там, телефону их не
   присылают. Закрытие хранится на сервере: закрыл на телефоне — нет и на
   компьютере.
   ────────────────────────────────────────────────────────────────────────── */

export interface Announcement {
  id: number;
  level: "info" | "warning";
  title: string;
  body: string;
  /** Узбекский текст — по желанию автора; показывается, только если есть оба поля. */
  titleUz: string | null;
  bodyUz: string | null;
}

export async function getActiveAnnouncements(): Promise<Announcement[]> {
  return trpcQuery<Announcement[]>("announcement.active");
}

export async function dismissAnnouncement(id: number): Promise<{ ok: boolean }> {
  return trpcMutation<{ ok: boolean }>("announcement.dismiss", { id });
}

export async function markNotificationRead(id: number): Promise<unknown> {
  return trpcMutation("notification.markRead", { id });
}

export async function markAllNotificationsRead(): Promise<unknown> {
  return trpcMutation("notification.markAllRead", undefined);
}

/* ── Показатели курьера ────────────────────────────────────────────────────
   Своё, а не чужое: без courierId сервер считает вошедшего.
   ────────────────────────────────────────────────────────────────────────── */
export interface CourierStats {
  courierId: number;
  courierName: string;
  /** Довезённые заказы — за них и платят. */
  delivered: number;
  /** Сорванные: магазин закрыт, отказ, не дозвонились. */
  failed: number;
  /** Довезены, но товар вернулся — полностью или частью. */
  returned: number;
  deliveredAmount: number;
  /** Наличные, привезённые в кассу. */
  cashCollected: number;
  /** В скольких РАЗНЫХ днях периода он что-то довёз. */
  workDays: number;
  /** Доля довезённого от назначенного. Ноль назначенных — мерить нечего. */
  successRate: number;
}

export async function getCourierKpi(period: "today" | "week" | "month" | "quarter" = "month"): Promise<CourierStats> {
  return trpcQuery<CourierStats>("kpi.courierKpi", { period });
}

/* ── Долги по моим заказам ─────────────────────────────────────────────────
   Кому идти собирать. Считается по заказам агента, за вычетом уже внесённых
   платежей; заказы без остатка сюда не попадают.
   ────────────────────────────────────────────────────────────────────────── */
export interface MyDebt {
  orderId: number;
  orderNumber: string;
  paymentMethod: string;
  status: string;
  createdAt: string;
  shopId: number;
  shopName: string;
  shopPhone: string | null;
  shopAddress: string | null;
  total: string;
  /** Все деньги, взятые по заказу, — и принятые кассой, и ещё нет. */
  paid: string;
  /** Осталось попросить у магазина. */
  remaining: string;
  /** Дальше — пусто у прежнего сервера. */
  /** Вернули товара по этому заказу на сумму. */
  returned?: string;
  /** Должен по счёту офиса: взятые наличные гасят долг, когда их примет касса. */
  owed?: string;
  /** Взято наличными, касса ещё не приняла. */
  inHand?: string;
}

/** withCash — и те заказы, где все деньги уже взяты и ждут кассы. */
export async function getMyDebts(): Promise<MyDebt[]> {
  return trpcQuery<MyDebt[]>("agent.myDebts", { withCash: true });
}

/* ── Долги магазинов целиком: для супервайзера ──────────────────────────────
   Не «сколько должны», а «сколько и КАК ДАВНО»: миллион недельного долга и
   миллион полугодового — это две разные организации, и решение, к кому ехать,
   принимается именно из различия. Возраст считается по неоплаченным заказам.
   ────────────────────────────────────────────────────────────────────────── */

/** Границы возраста: неделя — обычная отсрочка, месяц — пора ехать, два — трудные деньги. */
export type AgeBucket = "d0_7" | "d8_30" | "d31_60" | "d60plus";

export interface ShopAging {
  shopId: number;
  shopName: string;
  /** Телефон магазина: долг закрывается звонком, и номер нужен в той же строке. */
  phone: string | null;
  /** Агент, за которым числится магазин, — на чьём маршруте висит долг. */
  agentName: string | null;
  debt: number;
  buckets: Record<AgeBucket, number>;
  /** Долг без привязки к заказу: ручные начисления. Состарить его нечем. */
  unattributed: number;
  /** Возраст самого старого неоплаченного заказа, дней. */
  oldestDays: number | null;
}

export interface ReceivablesAging {
  totalDebt: number;
  buckets: Record<AgeBucket, number>;
  unattributed: number;
  debtorCount: number;
  shops: ShopAging[];
}

export async function getReceivablesAging(): Promise<ReceivablesAging> {
  return trpcQuery<ReceivablesAging>("shop.receivablesAging");
}

/* ── Переписка по заказу ───────────────────────────────────────────────────
   Часть заказа: сервер не даёт ни читать, ни писать в чужой.
   ────────────────────────────────────────────────────────────────────────── */
export interface OrderComment {
  id: number;
  orderId: number;
  userId: number;
  content: string;
  parentId: number | null;
  createdAt: string;
  userName: string | null;
  userAvatar: string | null;
  /** Ответы на этот комментарий — сервер уже собрал их деревом. */
  replies?: OrderComment[];
}

export async function getOrderComments(orderId: number): Promise<OrderComment[]> {
  return trpcQuery<OrderComment[]>("order.listComments", { orderId });
}

export async function addOrderComment(orderId: number, content: string, parentId?: number): Promise<{ id: number }> {
  return trpcMutation("order.addComment", { orderId, content, parentId });
}

/**
 * Каталог. С shopId — цены магазина (его прайс-лист, иначе карточка): те же,
 * по которым сервер посчитает заказ. Без shopId — карточка, как в справочнике.
 * priceListId (вместе с shopId) — прайс-лист существующего заказа: сервер
 * цену новой строки берёт ТОЛЬКО из него, и каталог должен показать ту же.
 */
export async function getProducts(search?: string, shopId?: number, priceListId?: number | null): Promise<Product[]> {
  const input = search || shopId ? { ...(search ? { search } : {}), ...(shopId ? { shopId, ...(priceListId ? { priceListId } : {}) } : {}) } : undefined;
  const res = await trpcQuery<Product[] | { data: Product[] }>("product.listAll", input);
  return Array.isArray(res) ? res : (res as { data?: Product[] })?.data ?? [];
}

export interface Territory {
  id: number;
  name: string;
  color?: string | null;
  shopCount?: number;
}

export async function getTerritories(): Promise<Territory[]> {
  return trpcQuery<Territory[]>("territory.list");
}

export async function getMyWorkZones(): Promise<Territory[]> {
  return trpcQuery<Territory[]>("agent.myWorkZones");
}

/**
 * Заказ отправляется дольше, чем обычный запрос.
 *
 * Общие 15 секунд рассчитаны на короткий JSON. Заказ на два десятка позиций
 * сервер проводит в одной транзакции — резервирует остаток по каждой строке,
 * считает цены и скидки, пишет движения склада, — и на сельском 3G ответа
 * можно ждать заметно дольше. Обрыв по таймауту здесь особенно неприятен: сам
 * заказ на сервере уже создан, а агент видит ошибку, и запись уходит в
 * очередь. Повтор безвреден — ключ идемпотентности тот же, сервер вернёт
 * существующий заказ, — но агент успевает решить, что заказ не прошёл, и
 * начинает звонить в офис.
 *
 * Столько же, сколько у создания магазина и загрузки фотографии, и по той же
 * причине.
 */
const ORDER_CREATE_TIMEOUT_MS = 120_000;

export async function createOrder(input: CreateOrderInput): Promise<CreatedOrder> {
  return trpcMutation<CreatedOrder>("order.create", input, { timeout: ORDER_CREATE_TIMEOUT_MS });
}

export async function getMyOrders(): Promise<Order[]> {
  const result = await trpcQuery<{ data: Order[]; total: number }>("order.myOrders");
  return result.data ?? [];
}

export async function getOrderById(id: number): Promise<OrderDetail | null> {
  return trpcQuery<OrderDetail | null>("order.getById", { id });
}

/**
 * Строка черновика повтора. Цена — ТЕКУЩАЯ и при ЭТОМ количестве (списки
 * магазина, ступень), остаток — основного склада; DECIMAL приходит строкой.
 */
export interface RepeatDraftLine {
  productId: number;
  name: string;
  code: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  available: string;
}

/**
 * Черновик «как в прошлый раз» (order.repeatDraft, веб api/services/order-repeat.ts).
 * Заказ из него не создаётся — только обычным order.create со всеми проверками.
 * Типы вписаны здесь, а не импортом: сверка с сервером читает файл текстом.
 */
export interface RepeatDraft {
  shop: { id: number; name: string };
  /** Какой заказ повторён; null — у магазина (у этого агента) заказов ещё не было. */
  source: { id: number; orderNumber: string; createdAt: string } | null;
  lines: RepeatDraftLine[];
  /** Товары того заказа, которые сняты с продажи, — по именам. */
  skipped: Array<{ productId: number; name: string; quantity: string }>;
  /** «В прошлый раз»: среднее по трём последним заказам магазина, только товары в продаже. */
  lastTime: Array<{ productId: number; quantity: string; orders: number }>;
}

/**
 * По orderId — состав этого заказа, по shopId — последнего заказа магазина.
 * Агенту видны только оформленные им заказы: чужой заказ — отказ, чужой
 * магазин — пустая подсказка.
 */
export async function getRepeatDraft(input: { orderId: number } | { shopId: number }): Promise<RepeatDraft> {
  return trpcQuery<RepeatDraft>("order.repeatDraft", input);
}

export async function cancelOrder(id: number): Promise<void> {
  return trpcMutation<void>("order.cancel", { id });
}

export async function deleteOrder(id: number): Promise<void> {
  return trpcMutation<void>("order.delete", { id });
}

export async function restoreOrder(id: number): Promise<void> {
  return trpcMutation<void>("order.restore", { id });
}

export async function updateOrder(id: number, data: { notes?: string; discount?: string }): Promise<void> {
  return trpcMutation<void>("order.update", { id, ...data });
}

/**
 * Правка состава заказа.
 *
 * Одним списком три действия, как их различает сервер: {itemId, quantity} —
 * изменить количество, {itemId, quantity: 0} — убрать позицию,
 * {productId, quantity, unitPrice} — добавить товар.
 *
 * Кому и когда это можно, решает сервер: свой заказ и пока он не уехал.
 */
export async function updateOrderItems(
  id: number,
  items: Array<{ itemId?: number; productId?: number; quantity: number; unitPrice?: string }>,
): Promise<void> {
  return trpcMutation<void>("order.updateItems", { id, items });
}

/**
 * Перенести обещанный срок доставки.
 *
 * Своя ручка, а не order.update: та открыта только офису и заодно правит
 * скидку со способом оплаты. Здесь ровно одна возможность — та, что нужна
 * агенту, которому магазин звонит: «сегодня не успеваем, привезём в
 * понедельник».
 *
 * null означает снятое обещание, а не «оставить как было»: иначе ошибочно
 * поставленный срок нечем было бы убрать. Сервер откажет по закрытому
 * заказу — переписывать обещание задним числом нельзя.
 */
export async function setPromisedDelivery(orderId: number, promisedDeliveryAt: string | null): Promise<void> {
  return trpcMutation<void>("order.setPromisedDelivery", { orderId, promisedDeliveryAt });
}

export async function listAllOrders(params?: { page?: number; pageSize?: number; status?: Order["status"]; showDeleted?: boolean }): Promise<{ data: Order[]; total: number }> {
  return trpcQuery<{ data: Order[]; total: number }>("order.list", params ?? {});
}

export async function getShop(id: number): Promise<Shop | null> {
  try {
    return await trpcQuery<Shop | null>("agent.getShopById", { id });
  } catch (e: unknown) {
    if (e instanceof Error && e.message.includes("empty json payload")) return null;
    throw e;
  }
}

/** Только изменённые поля. territoryId: null — вынуть из территории; фото грузится отдельно, uploadShopPhoto. */
export interface ShopChange {
  name?: string;
  ownerName?: string;
  phone?: string;
  address?: string;
  city?: string;
  district?: string;
  notes?: string;
  territoryId?: number | null;
  gpsLat?: string;
  gpsLng?: string;
}

export async function updateShop(id: number, data: ShopChange): Promise<void> {
  await trpcMutation("agent.updateMyShop", { id, ...data });
}

export async function uploadShopPhoto(shopId: number, dataUrl: string): Promise<void> {
  await trpcMutation("agent.uploadMyShopPhoto", { shopId, dataUrl });
}

/**
 * How long an image upload may take before we give up.
 *
 * The shared 15s default is sized for JSON round-trips of a few kilobytes. A
 * photo goes up as base64 inside that same JSON body — commonly 1.5–3 MB — and
 * on the rural 3G an agent actually has, that is a minute or more. Under the
 * old timeout those uploads could not succeed at all outside a city: the
 * request was cut off mid-flight and the agent was told "Ошибка загрузки".
 */
const UPLOAD_TIMEOUT_MS = 120_000;

/** Roughly what the server's 5,000,000-character limit allows, in bytes. */
export const MAX_UPLOAD_BYTES = 3_500_000;

/**
 * Upload a base64 image to S3 via server. Returns the public URL.
 *
 * @param pause Пауза перед новой попыткой; false — больше не пробовать.
 */
export async function uploadFile(
  dataUrl: string,
  folder: "products" | "shops" | "avatars" | "visits" = "products",
  pause: (ms: number) => Promise<boolean> = ms => new Promise(resolve => { setTimeout(() => resolve(true), ms); }),
): Promise<string> {
  // Check before spending a minute of the agent's connection on a body the
  // server is going to refuse anyway, and say so in terms they can act on.
  const base64Length = dataUrl.length - (dataUrl.indexOf(",") + 1);
  if (base64Length * 0.75 > MAX_UPLOAD_BYTES) {
    throw new Error("Фото слишком большое. Снимите заново или выберите другое.");
  }
  // A dropped upload used to lose the photo outright: the caller caught the
  // error, showed "Ошибка загрузки" and the image was gone — for a merchandiser
  // that is the proof of the visit they just made, and re-taking it means
  // walking back into the shop. Signal on the road comes and goes over seconds,
  // so a couple of spaced retries recover most of these.
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0 && !(await pause(attempt * 3000))) break;
    try {
      const result = await trpcMutation<{ url: string }>(
        "upload.file",
        { dataUrl, folder },
        { timeout: UPLOAD_TIMEOUT_MS }
      );
      return result.url;
    } catch (e) {
      lastError = e;
      // The server looked at it and said no — too large, wrong format, not
      // signed in. Sending the identical bytes again cannot change that.
      if ((e as { serverRejected?: boolean })?.serverRejected) throw e;
    }
  }
  throw lastError;
}

export interface UpdateProfileInput {
  name?: string;
  phone?: string;
  avatar?: string;
}

export async function updateProfile(input: UpdateProfileInput): Promise<void> {
  await trpcMutation("user.updateMe", input);
}

/** После смены пароля прежний ключ входа не действует — сервер сразу отдаёт новый. Раньше на этом выбрасывало из программы. */
export async function changePassword(input: { currentPassword: string; newPassword: string }): Promise<void> {
  const res = await trpcMutation<{ success: boolean; token?: string } | null>("user.changePassword", input);
  if (res?.token) await SecureStore.setItemAsync("session_token", res.token);
}

export interface TenantBranding {
  companyName: string;
  logoUrl: string | null;
  currency: string;
  currencySymbol: string;
}

/** Оформление арендатора — branding.get. */
export interface TenantBrandingResponse {
  primaryColor: string | null;
  secondaryColor: string | null;
  accentColor?: string | null;
  logoUrl: string | null;
  faviconUrl: string | null;
  appName: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  loginTitle: string | null;
  loginSubtitle: string | null;
  footerText: string | null;
  mobileTheme: "light" | "dark" | "auto";
}

export async function getTenantBranding(): Promise<TenantBrandingResponse> {
  return trpcQuery<TenantBrandingResponse>("branding.get");
}

/**
 * Денежные настройки организации — settings.brandingAuth.
 *
 * Полный settings.get отдал бы заодно банковский счёт, ИНН и директора —
 * агенту на телефон эти реквизиты незачем.
 */
export interface TenantMoneySettings {
  companyName: string | null;
  logoUrl: string | null;
  currency: string | null;
  currencySymbol: string | null;
  symbolPosition: "before" | "after" | null;
}

export async function getTenantMoneySettings(): Promise<TenantMoneySettings> {
  return trpcQuery<TenantMoneySettings>("settings.brandingAuth");
}

// ── Courier / Deliveries ──────────────────────────────────────────────────────

export interface Delivery {
  id: number;
  orderNumber: string;
  status: string;
  deliveryStatus: string;
  total: string;
  shopName: string | null;
  shopAddress: string | null;
  shopCity: string | null;
  shopGpsLat: string | null;
  shopGpsLng: string | null;
  createdAt: string;
  deliveredAt: string | null;
  /** Дальше — то, чего сервер прежней версии не присылает. */
  shopPhone?: string | null;
  subtotal?: string;
  discount?: string | null;
  /** Уже заплачено: взять осталось total − paidTotal. */
  paidTotal?: string;
  /** На сколько дней курьер вправе дать отсрочку этому магазину. */
  graceDays?: number;
  /** Как договорились платить, когда оформляли. */
  paymentMethod?: string | null;
  /** Когда обещали привезти. */
  promisedDeliveryAt?: string | null;
  /** Просьба к заказу: «заезд со двора», «позвонить за час». */
  notes?: string | null;
  totalWeightKg?: string | number;
  shopId?: number | null;
  shopPhotoUrl?: string | null;
  /** Состав: без связи открыть заказ по одному нечем. */
  items?: { id: number; productId: number; productName: string; unit: string | null; quantity: string; unitPrice: string; photoUrl?: string | null }[];
}

export async function listMyDeliveries(): Promise<Delivery[]> {
  return trpcQuery<Delivery[]>("courier.listMyDeliveries", { withItems: true });
}

export async function assignCourier(orderId: number, courierId: number): Promise<void> {
  await trpcMutation("courier.assignCourier", { orderId, courierId });
}

/*
  Отметки курьера ждут дольше обычных 15 с — как создание заказа.

  Отметка списывает склад и пишет платёж; сервер за городом отвечает
  медленно, и 15 секунд обрывали запрос, который на сервере уже прошёл.
  Очередь повторяла его — сервер теперь отвечает на повтор «дубль», но
  лучше не обрывать первый.
*/
const DELIVERY_TIMEOUT_MS = 120_000;

export async function markOutForDelivery(orderId: number): Promise<void> {
  await trpcMutation("courier.markOutForDelivery", { orderId }, { timeout: DELIVERY_TIMEOUT_MS });
}

/** recordedAt — когда отметка сделана (шлёт очередь): доставка в 23:50 без связи остаётся во вчерашнем дне. */
export async function markDelivered(orderId: number, cashAmount?: string, recordedAt?: string): Promise<void> {
  await trpcMutation("courier.markDelivered", { orderId, cashAmount, recordedAt }, { timeout: DELIVERY_TIMEOUT_MS });
}

export async function markFailed(orderId: number, reason?: string, recordedAt?: string): Promise<void> {
  await trpcMutation("courier.markFailed", { orderId, reason, recordedAt }, { timeout: DELIVERY_TIMEOUT_MS });
}

export interface CompleteDeliveryInput {
  orderId: number;
  /** Когда отметка сделана на телефоне; шлёт очередь. */
  recordedAt?: string;
  result: "paid" | "partial_paid" | "returned" | "partial_returned";
  paidAmount?: string;
  paymentMethod?: "cash" | "card" | "transfer";
  debtDueDate?: string;
  returnReason?: string;
  returnedItems?: Array<{ itemId: number; returnedQty: number }>;
  notes?: string;
}

export async function completeDelivery(input: CompleteDeliveryInput): Promise<{ success: boolean; result: string; finalStatus: string; duplicate?: boolean }> {
  return trpcMutation("courier.completeDelivery", input, { timeout: DELIVERY_TIMEOUT_MS });
}

// ── Merchandiser / Visit Reports ──────────────────────────────────────────────

export interface VisitReport {
  id: number;
  shopId: number;
  userId: number;
  planId: number;
  photos?: string[];
  /** null — отчёт без чек-листа (json-колонка); экраны его не читают. */
  checklist: null | Array<{
    productId: number;
    productName: string;
    present: boolean;
    price?: string;
    promoNote?: string;
  }>;
  competitorNotes: string | null;
  createdAt: string;
  userName: string | null;
  shopName: string | null;
}

export interface SubmitReportInput {
  planId: number;
  shopId: number;
  photos: string[];
  checklist: Array<{
    productId: number;
    productName: string;
    present: boolean;
    price?: string;
    promoNote?: string;
  }>;
  competitorNotes?: string;
  /** Когда отчёт составлен: ушедший вечером утренний визит остаётся утренним. */
  recordedAt?: string;
}

export async function submitVisitReport(input: SubmitReportInput): Promise<{ success: boolean; reportId: number }> {
  // Отчёт с чек-листом на сотни строк и ссылками на фото шёл с таймаутом
  // по умолчанию в 15 с: на слабой связи в магазине он рвался после того,
  // как сервер уже вставил строку, и повтор давал второй отчёт по плану.
  return trpcMutation<{ success: boolean; reportId: number }>("merchandiser.submitReport", input, { timeout: 120_000 });
}

export async function getReportById(id: number): Promise<VisitReport | null> {
  return trpcQuery<VisitReport | null>("merchandiser.getReportById", { id });
}

export async function getReportsByShop(shopId: number, page = 1, pageSize = 25): Promise<{ data: VisitReport[]; total: number }> {
  return trpcQuery("merchandiser.getReportsByShop", { shopId, page, pageSize });
}

// ── Push notifications ────────────────────────────────────────────────────────
export async function registerPushToken(pushToken: string): Promise<{ success: boolean }> {
  return trpcMutation<{ success: boolean }>("user.registerPushToken", { pushToken });
}

// ── Sales targets ─────────────────────────────────────────────────────────────
export interface SalesTarget {
  id: number;
  userId: number;
  userName: string | null;
  shopId?: number;
  periodType: "daily" | "weekly" | "monthly";
  periodStart: string;
  periodEnd: string;
  targetAmount: string;
  actualAmount: string;
  notes?: string;
}

export async function getSalesTargets(filters?: { periodType?: "daily" | "weekly" | "monthly"; userId?: number }): Promise<SalesTarget[]> {
  return trpcQuery<SalesTarget[]>("salesTarget.list", filters);
}

/** Норма человека на месяц и сколько из неё сделано. */
export interface NormRow {
  userId: number;
  userName: string | null;
  targetAmount: string;
  actualAmount: string;
  revenueCompletion: number;
  /** С какого числа действует: не поставили новую — работает прошлая. */
  since?: string;
  /** null — такой нормы нет. */
  orderCountTarget?: number | null;
  visitTarget?: string | null;
  actualOrderCount?: number;
  actualVisitPct?: string;
}

/** month — «2026-12»; без него — этот. */
export async function getSalesTargetSummary(month?: string): Promise<NormRow[]> {
  return trpcQuery("salesTarget.summary", month ? { month } : undefined);
}

// ── Commissions ───────────────────────────────────────────────────────────────
export interface Commission {
  id: number;
  userId: number;
  userName: string | null;
  commissionRate: string;
  periodType: "monthly" | "quarterly";
  periodStart: string;
  periodEnd: string;
  salesAmount: string;
  commissionAmount: string;
  status: "pending" | "approved" | "paid";
}

export async function getCommissions(filters?: { periodType?: "monthly" | "quarterly"; userId?: number; status?: "pending" | "approved" | "paid" }): Promise<Commission[]> {
  return trpcQuery<Commission[]>("commission.list", filters);
}

export async function setCommissionRate(userId: number, commissionRate: number): Promise<{ success: boolean }> {
  return trpcMutation<{ success: boolean }>("commission.setRate", { userId, commissionRate });
}

// ── Quota (my monthly plan) ──────────────────────────────────────────────────
export interface MyQuota {
  revenue: { target: number; actual: number; pct: number };
  orders: { target: number; actual: number; pct: number };
  visits: { target: number; actual: number; pct: number };
  month: string;
  /** Days in the plan's month, and how many of them have passed. */
  daysTotal: number;
  daysElapsed: number;
  /** С какого числа действует: норма тянется с прошлого месяца, пока не поставят новую. Пусто у прежнего сервера. */
  since?: string;
  /** Рабочие дни месяца: в выходной норму не догоняют. Пусто у прежнего сервера. */
  workDays?: { total: number; passed: number; left: number };
}

export async function getMyQuota(month?: string): Promise<MyQuota | null> {
  return trpcQuery<MyQuota | null>("salesTarget.myQuota", month ? { month } : undefined);
}

export interface CreateSalesTargetInput {
  userId: number;
  periodType: "monthly";
  periodStart: string;
  periodEnd: string;
  targetAmount: number;
  /** Нет — не трогать; null — снять. */
  orderCountTarget?: number | null;
  visitTarget?: number | null;
  notes?: string;
}

export async function createSalesTarget(input: CreateSalesTargetInput): Promise<{ success: boolean; id: number }> {
  return trpcMutation("salesTarget.upsert", input);
}

export async function bulkCreateSalesTargets(periodStart: string, periodEnd: string, targets: Array<{ userId: number; targetAmount: number; orderCountTarget?: number; visitTarget?: number }>): Promise<{ success: boolean; created: number; updated: number }> {
  return trpcMutation("salesTarget.bulkUpsert", { periodStart, periodEnd, targets });
}

// ── Agent KPI ────────────────────────────────────────────────────────────────
export interface AgentKpiData {
  kpiScore: number;
  kpiGrade: "A" | "B" | "C" | "D" | "F";
  totalPlans: number;
  visitedPlans: number;
  skippedPlans: number;
  visitCompletionRate: number;
  orderCount: number;
  revenue: number;
  avgOrderValue: number;
  returnCount: number;
  returnRate: number;
  assignedShops: number;
  totalDebt: number;
  debtCollectionRate: number;
  targetRevenue: number;
  targetProgress: number;
  /** Не продаёт (мерчандайзер): балл — только по визитам. */
  visitsOnly?: boolean;
  salary?: { base: number; commission: number; total: number };
}

export async function getAgentKpi(period: "week" | "month" | "quarter"): Promise<AgentKpiData> {
  return trpcQuery<AgentKpiData>("kpi.agentKpi", { period });
}

/* ── Зарплата ──────────────────────────────────────────────────────────────
   Своя, а не чужая: сервер считает строго по вошедшему (ctx.user.id).
   Открыто и агенту, и курьеру — расчёт у них разный, а ручка одна.
   ────────────────────────────────────────────────────────────────────────── */
export interface MySalary {
  agentName: string;
  /** Подпись периода, «ГГГГ-ММ-ДД — ГГГГ-ММ-ДД» — её рисует сервер. */
  period: string;

  baseSalary: number;
  commissionRate: number;
  salesAmount: number;
  commissionAmount: number;
  /**
   * По скольким проданным товарам процент НЕ общий.
   *
   * Этим объясняется расхождение суммы с простым «продажи × процент»: без
   * пояснения человек читает его как ошибку расчёта.
   */
  productRateCount: number;

  kpiScore: number;

  /** Чем платят курьеру: суммой за довезённую заявку или процентом. */
  courierPayMode: "per_delivery" | "percent";
  deliveryRate: number;
  deliveredCount: number;
  deliveredAmount: number;
  deliveryPay: number;

  /** Обед и дорожные — ставки ЗА ОДИН рабочий день. */
  mealAllowance: number;
  travelAllowance: number;
  /** В скольких днях периода человек выходил возить. */
  workDays: number;
  allowancePay: number;

  totalSalary: number;

  breakdown: {
    base: number;
    commission: number;
    fraudDeduction: number;
    /** Недостача в кассе и машине: вычтена из итога, со знаком минус. */
    cashShortage?: number;
    delivery: number;
    allowance: number;
  };
  /** Недостача, которой зарплаты не хватило: ещё не удержана. */
  cashShortageLeft?: number;
  /** Месяц, с которого человек работает («ГГГГ-ММ»): дальше листать нечего. Нет — старый сервер, прошлые месяцы он не отдаёт. */
  firstMonth?: string;
}

/** back — сколько периодов назад: первого числа платят за прошлый месяц. */
export async function getMySalary(period: "week" | "month" | "quarter" = "month", back = 0): Promise<MySalary> {
  return trpcQuery<MySalary>("kpi.salary", { period, offset: back });
}

/** Одна выдача денег на руки. */
export interface MyPayout {
  id: number;
  /** Аванс отличается от выплаты только тем, что выдан до конца периода. */
  kind: "payout" | "advance";
  amount: string;
  paidAt: string;
  note: string | null;
  /**
   * Когда человек сам подтвердил получение.
   *
   * Пусто — не «не получил», а «ещё не подтвердил»: деньги могли отдать в
   * руки, а телефон он откроет вечером.
   */
  confirmedAt: string | null;
  /** День, за который выдано («ГГГГ-ММ-ДД»). У старых записей и старого сервера пусто. */
  forDay?: string | null;
  /** Относится ли к запрошенному периоду: выданное за прошлый месяц видно, но остаток этого не уменьшает. */
  inPeriod?: boolean;
}

export async function getMyPayouts(period: "week" | "month" | "quarter" = "month", back = 0): Promise<MyPayout[]> {
  return trpcQuery<MyPayout[]>("kpi.myPayouts", { period, offset: back });
}

export async function confirmPayout(id: number): Promise<{ success: boolean }> {
  return trpcMutation("kpi.confirmPayout", { id });
}

// ── Returns ───────────────────────────────────────────────────────────────────
export interface Return {
  id: number;
  returnNumber: string;
  orderId?: number;
  shopId: number;
  shopName?: string;
  agentId?: number;
  agentName?: string;
  status: "pending" | "approved" | "rejected" | "completed";
  reason: "defect" | "wrong_item" | "expired" | "damaged" | "other";
  notes?: string;
  totalAmount: string;
  createdAt: string;
  /** Кто завёл: агент с телефона или оператор с сайта. */
  createdByName?: string | null;
}

export interface ReturnItem {
  id: number;
  productId: number;
  productName?: string;
  productCode?: string;
  quantity: string;
  unitPrice: string;
  subtotal: string;
  reason?: string;
  condition?: string;
}

export async function getReturns(filters?: { status?: Return["status"]; shopId?: number; page?: number; pageSize?: number }): Promise<{ data: Return[]; total: number }> {
  return trpcQuery("returns.list", filters);
}

/** Решение офиса: одобрить или отклонить; одобренный — провести на склад или списать. */
export async function setReturnStatus(id: number, status: "approved" | "rejected" | "completed", disposition?: "restock" | "write_off"): Promise<{ success: boolean }> {
  return trpcMutation<{ success: boolean }>("returns.updateStatus", { id, status, disposition });
}

export async function getReturnById(id: number): Promise<(Return & { items: ReturnItem[] }) | null> {
  return trpcQuery("returns.getById", { id });
}

export async function createReturn(input: {
  orderId?: number;
  shopId: number;
  reason: "defect" | "wrong_item" | "expired" | "damaged" | "other";
  notes?: string;
  items: Array<{ productId: number; quantity: number; unitPrice: number; reason?: string; condition?: string }>;
}): Promise<{ id: number; returnNumber: string }> {
  return trpcMutation("returns.create", input);
}

export async function getReturnsSummary(): Promise<Array<{ reason: string; count: number; totalAmount: string }>> {
  return trpcQuery("returns.summary");
}

// ── Reorder alerts ────────────────────────────────────────────────────────────
export interface ReorderAlert {
  productId: number;
  productName: string;
  productCode?: string;
  category?: string;
  currentStock: string;
  reorderPoint: string;
  dailyVelocity: string;
  daysUntilStockout: number;
  dynamicReorderPoint: number;
  alertLevel: "ok" | "warning" | "critical";
}

export async function getReorderAlerts(days?: number): Promise<ReorderAlert[]> {
  return trpcQuery<ReorderAlert[]>("warehouseReports.reorderAlerts", { days: days ?? 30 });
}

// ── Price lists ───────────────────────────────────────────────────────────────
export interface PriceList {
  id: number;
  name: string;
  description?: string;
  type: "shop" | "tier" | "volume";
  isActive: boolean;
  priority: number;
  itemCount: number;
  shopCount: number;
  createdAt: string;
}

export interface PriceListItem {
  id: number;
  productId: number;
  productName?: string;
  productCode?: string;
  price: string;
  minQuantity: string;
  unitPrice?: string;
}

export async function getPriceLists(): Promise<PriceList[]> {
  return trpcQuery<PriceList[]>("priceList.list");
}

export async function getPriceListById(id: number): Promise<(Omit<PriceList, "itemCount" | "shopCount"> & { items: PriceListItem[]; assignments: Array<{ id: number; shopId: number; shopName?: string }> }) | null> {
  return trpcQuery("priceList.getById", { id });
}

export async function getPriceForProduct(productId: number, shopId: number, quantity?: number): Promise<{ price: string; source: string }> {
  return trpcQuery("priceList.getPrice", { productId, shopId, quantity: quantity ?? 1 });
}

// ── Route optimization ────────────────────────────────────────────────────────
export interface OptimizedRoute {
  id: number;
  shopId: number;
  shopName?: string;
  shopAddress?: string;
  shopCity?: string;
  shopDebt?: string;
  distance: number;
}

export async function getOptimizedRoute(currentLat: number, currentLng: number, date?: string): Promise<{ plans: OptimizedRoute[]; totalDistance: number; totalStops: number }> {
  return trpcQuery("agent.getOptimizedRoute", { currentLat, currentLng, date });
}

// ── Partial Payment ──────────────────────────────────────────────────────────

/** Чем отдали деньги. */
export type PayWay = "cash" | "card" | "transfer";

export interface RecordPartialPaymentInput {
  orderId: number;
  paidAmount: string;
  method: PayWay;
  debtDueDate?: string;
  notes?: string;
  /** Ключ повтора: один на оплату, тот же при каждой попытке. */
  idempotencyKey?: string;
  /** Когда деньги взяли: оплата, ждавшая связи, остаётся своим днём. */
  recordedAt?: string;
}

export async function recordPartialPayment(input: RecordPartialPaymentInput): Promise<{ success: boolean }> {
  return trpcMutation("order.recordPartialPayment", input);
}

// ── Partial Delivery ─────────────────────────────────────────────────────────

export interface RecordPartialDeliveryInput {
  orderId: number;
  items: Array<{ itemId: number; deliveredQuantity: number; returnReason?: string }>;
  photos?: string[];
}

export async function recordPartialDelivery(input: RecordPartialDeliveryInput): Promise<{ success: boolean }> {
  return trpcMutation("order.recordPartialDelivery", input);
}

// ── Combined Delivery + Payment ──────────────────────────────────────────────

export interface RecordDeliveryAndPaymentInput {
  orderId: number;
  deliveredItems: Array<{ itemId: number; deliveredQuantity: number; returnReason?: string }>;
  payment: { paidAmount: string; method: "cash" | "card" | "transfer"; debtDueDate?: string; notes?: string; idempotencyKey?: string };
  photos?: string[];
}

export async function recordDeliveryAndPayment(input: RecordDeliveryAndPaymentInput): Promise<{ success: boolean }> {
  return trpcMutation("order.recordDeliveryAndPayment", input);
}

// ── Order Adjustments ────────────────────────────────────────────────────────

export interface OrderAdjustment {
  id: number;
  type: string;
  oldValue: unknown;
  newValue: unknown;
  reason: string | null;
  photos: string[] | null;
  createdAt: string;
  adjustedByName: string | null;
}

export async function getOrderAdjustments(orderId: number): Promise<OrderAdjustment[]> {
  return trpcQuery("order.getAdjustments", { orderId });
}

// ── Order Payments ───────────────────────────────────────────────────────────

export interface OrderPayment {
  id: number;
  amount: string;
  type: string;
  paymentMethod: string | null;
  status: string | null;
  totalOrderAmount: string | null;
  paidAmount: string | null;
  debtAmount: string | null;
  debtDueDate: string | null;
  paidAt: string | null;
  notes: string | null;
  createdAt: string;
  createdByName: string | null;
}

export async function getOrderPayments(orderId: number): Promise<OrderPayment[]> {
  return trpcQuery("order.getOrderPayments", { orderId });
}

// ── Наличные на руках — по расчёту заказов ───────────────────────────────────

/*
  Касса убрана (владелец, 18.09.2026): деньги живут в заказе. Наличные,
  записанные курьером или агентом при доставке и сборе долга, — «на руках»,
  пока офис не примет их, закрывая расчёт по заказу. Ручка отдаёт ровно то,
  что нужно человеку вечером: сколько сдать и по скольким заказам.
*/
export interface MyCash {
  amount: number;
  orders: number;
  since: string | null;
}

export async function getMyCash(): Promise<MyCash> {
  return trpcQuery("order.myCash");
}

/*
  Ван-селлинг: продажа с машины. Включается в настройках фирмы; загрузку и
  вечерний расчёт проводит склад в вебе, здесь — только работа водителя.
*/
export interface VanStatus { enabled: boolean; planAllows: boolean }
export interface MyVan { id: number; name: string; plate: string | null; items: number; units: number; value: number }
export interface VanDayLine {
  productId: number; name: string; unit: string | null; unitPrice: number;
  loaded: number; sold: number; onHand: number;
  /** Сколько можно продать: остаток без просроченного. */
  sellable: number;
  /* Прежний сервер этого не присылает — список без фото, поиск только по названию. */
  photoUrl?: string | null; code?: string | null; barcode?: string | null; category?: string | null;
}
export interface VanDaySale { id: number; orderNumber: string; shopName: string; total: number; paymentMethod: string | null; deliveredAt?: string | null; cash: number; credit: number; closed: boolean }
export interface VanDay {
  since: string | null;
  lines: VanDayLine[];
  sales: VanDaySale[];
  /** cash — наличные на руках по этой машине: столько сдавать вечером. */
  totals: { count: number; total: number; cash: number; nonCash: number; credit: number };
}
export interface VanShop {
  id: number; name: string; ownerName: string | null; address: string | null; debt: string | null; creditLimit: string | null;
  /* Прежний сервер этого не присылает. */
  photoUrl?: string | null; gpsLat?: string | null; gpsLng?: string | null;
}
export interface VanItem { productId: number; quantity: number }

export async function getVanStatus(): Promise<VanStatus> {
  return trpcQuery("van.status");
}
export async function getMyVans(): Promise<MyVan[]> {
  return trpcQuery("van.list");
}
export async function getVanDay(vanId: number): Promise<VanDay> {
  return trpcQuery("van.day", { vanId });
}
export async function getVanDebts(): Promise<{ people: Array<{ userId: number; balance: number }> }> {
  return trpcQuery("van.debts");
}
/** near — где стоит машина: ближайшие первыми. Прежний сервер места не поймёт и ответит по алфавиту. */
export async function getVanShops(search?: string, near?: { lat: number; lng: number }): Promise<VanShop[]> {
  return trpcQuery("van.shops", search || near ? { search, near } : undefined);
}
export async function getVanQuote(input: { vanId: number; shopId: number; items: VanItem[] }): Promise<{ total: number; lines: Array<{ productId: number; price: number }> }> {
  return trpcQuery("van.quote", input);
}
export interface VanSaleInput {
  vanId: number; shopId: number; items: VanItem[]; paymentMethod: "cash" | "card" | "transfer" | "debt";
  paidAmount: number; expectedTotal: number; idempotencyKey: string;
  /** Когда продали: без связи продажа доходит позже. */
  recordedAt?: string;
}
export interface VanSaleDone { id: number; orderNumber: string; total: number; idempotent: boolean }
export async function vanSale(input: VanSaleInput): Promise<VanSaleDone> {
  return trpcMutation("van.sale", input, { timeout: 30_000 });
}

/* ══ Офис: заказы всей фирмы ══════════════════════════════════════════════
   Директор и оператор видят все заказы (order.list), агент — свои
   (order.myOrders). Решение по удержанному заказу — смена статуса: «новый» —
   подтвердили, «отменён» — отказали.
   ────────────────────────────────────────────────────────────────────────── */
export type OrderStatusName = "new" | "processing" | "shipped" | "pending" | "delivered" | "cancelled" | "returned";

export interface CompanyOrder {
  id: number;
  orderNumber: string;
  status: OrderStatusName;
  total: string;
  createdAt: string;
  shopId: number;
  shopName: string | null;
  agentName: string | null;
  courierName: string | null;
  paymentMethod: string | null;
  deliveryStatus: string | null;
  /** Почему заказ ждёт офиса; старый сервер в списке её не присылает — причина есть в самом заказе. */
  holdReason?: string | null;
}

export async function getCompanyOrders(input: {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: OrderStatusName;
  /** Доставлены, а деньги офис ещё не принял. */
  awaitingMoney?: boolean;
  agentIds?: number[];
  /** Заказы одного магазина — в его карточке. */
  shopId?: number;
  dateFrom?: string;
  dateTo?: string;
}): Promise<{ data: CompanyOrder[]; total: number }> {
  return trpcQuery<{ data: CompanyOrder[]; total: number }>("order.list", input);
}

export interface OrderCounts {
  newCount: number;
  processingCount: number;
  shippedCount: number;
  pendingCount: number;
  /** Доставлены и ждут расчёта. */
  awaitingMoneyCount: number;
}

export async function getOrderCounts(): Promise<OrderCounts> {
  return trpcQuery<OrderCounts>("order.stats");
}

export async function setOrderStatus(id: number, status: OrderStatusName): Promise<{ success: boolean }> {
  return trpcMutation<{ success: boolean }>("order.updateStatus", { id, status });
}

/* ══ Директор: план, команда, деньги ═══════════════════════════════════════ */

export type ForecastTone = "green" | "yellow" | "red" | "early" | "none";

/** Продано с начала месяца, план и чем месяц кончится при нынешнем темпе. */
export interface ForecastLine {
  fact: number;
  plan: number | null;
  forecast: number;
  forecastPct: number | null;
  needPerDay: number | null;
  tone: ForecastTone;
}

export interface PlanForecast {
  month: string;
  days: { total: number; passed: number; left: number };
  /** Первые рабочие дни месяца: судить рано. */
  early: boolean;
  company: ForecastLine;
  agents: Array<ForecastLine & { userId: number; name: string }>;
}

export async function getPlanForecast(): Promise<PlanForecast> {
  return trpcQuery<PlanForecast>("salesTarget.forecast");
}

export type KpiPeriod = "week" | "month" | "quarter";

export interface TeamAgent {
  agentId: number;
  agentName: string;
  orderCount: number;
  revenue: number;
  totalPlans: number;
  visitedPlans: number;
  kpiScore: number;
  kpiGrade: "A" | "B" | "C" | "D" | "F";
}

export async function getTeamAgents(period: KpiPeriod): Promise<TeamAgent[]> {
  return trpcQuery<TeamAgent[]>("kpi.agentList", { period });
}

export interface TeamCourier {
  courierId: number;
  courierName: string;
  delivered: number;
  failed: number;
  returned: number;
  deliveredAmount: number;
  cashCollected: number;
  successRate: number;
}

export async function getTeamCouriers(period: KpiPeriod): Promise<TeamCourier[]> {
  return trpcQuery<TeamCourier[]>("kpi.courierList", { period });
}

/** Заказы дня по агентам: сколько оформил и на сколько. */
export interface AgentDay {
  agentId: number;
  agentName: string | null;
  orderCount: number;
  totalValue: string;
}

export async function getAgentDays(day: string): Promise<AgentDay[]> {
  return trpcQuery<AgentDay[]>("order.agentSummary", { dateFrom: day, dateTo: day });
}

export interface Employee {
  id: number;
  name: string;
  phone: string | null;
  avatar: string | null;
  role: string;
  status: string;
  lastSignInAt: string | null;
}

export async function getEmployees(): Promise<{ data: Employee[]; total: number }> {
  return trpcQuery<{ data: Employee[]; total: number }>("user.list", { page: 1, pageSize: 1000 });
}

export async function getAgentDetail(agentId: number, period: KpiPeriod): Promise<AgentKpiData> {
  return trpcQuery<AgentKpiData>("kpi.agentDetail", { agentId, period });
}

/** Работа одного курьера за срок. */
export async function getCourierDetail(courierId: number, period: KpiPeriod): Promise<{ stats: CourierStats }> {
  return trpcQuery<{ stats: CourierStats }>("kpi.courierDetail", { courierId, period });
}

export async function getSalaryOf(agentId: number, period: KpiPeriod): Promise<MySalary> {
  return trpcQuery<MySalary>("kpi.salaryOf", { agentId, period });
}

/** Итог периода: выручка, себестоимость, расходы, прибыль. Только директору. */
export interface PnlPeriod {
  revenue: number;
  discount: number;
  orderCount: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  /** Траты на приходы: доставка, растаможка. */
  purchaseExpenses: number;
  /** Выданные зарплаты и авансы — по дню выдачи. */
  payrollExpenses: number;
  operatingExpenses: number;
  netProfit: number;
  netMarginPct: number;
}

/** День, неделя или месяц ряда: «ГГГГ-ММ-ДД» с первого по последний день. */
export interface PnlPoint { start: string; end: string; revenue: number; netProfit: number; operatingExpenses: number }

export interface Pnl {
  current: PnlPeriod;
  /** Пусто — за прошлый срок данных нет, сравнивать не с чем. */
  previous: PnlPeriod | null;
  deltas: { revenue: number | null; grossProfit: number | null; operatingExpenses: number | null; netProfit: number | null };
  series: { granularity: "day" | "week" | "month"; points: PnlPoint[] };
  /** С каким сроком сравнили: столько же дней сразу перед этим. */
  prevPeriod: { from: string; to: string } | null;
}

export async function getPnl(from: string, to: string): Promise<Pnl> {
  return trpcQuery<Pnl>("analytics.pnl", { from, to });
}

/** Начислено каждому за месяц. */
export interface SalaryRow {
  agentId: number;
  agentName: string;
  role: string;
  totalSalary: number;
}

/** offset — сколько месяцев назад: 0 — этот. */
export async function getSalaryReport(offset: number, period: KpiPeriod = "month"): Promise<SalaryRow[]> {
  return trpcQuery<SalaryRow[]>("kpi.salaryReport", { period, offset });
}

/** Выдано на руки: аванс или выплата. */
export interface TeamPayout {
  id: number;
  userId: number;
  userName: string;
  kind: "payout" | "advance";
  amount: string;
  paidAt: string;
  note: string | null;
  confirmedAt: string | null;
}

export async function getTeamPayouts(offset: number, period: KpiPeriod = "month"): Promise<TeamPayout[]> {
  return trpcQuery<TeamPayout[]>("kpi.payouts", { period, offset });
}

export async function getControlStatus(): Promise<{ enabled: boolean; planAllows: boolean }> {
  return trpcQuery<{ enabled: boolean; planAllows: boolean }>("control.status");
}

/** Деньги в поле: у кого на руках и сколько заказов ждут расчёта. */
export interface FieldMoney {
  onHands: Array<{ userId: number; name: string; amount: number; orders: number; hours: number }>;
  awaiting: { count: number; total: number; oldestAt: string | null };
}

export async function getFieldMoney(): Promise<FieldMoney> {
  return trpcQuery<FieldMoney>("control.money");
}

export async function getStockValue(): Promise<{ totalCostValue: string; totalRetailValue: string; totalUnits: string }> {
  return trpcQuery<{ totalCostValue: string; totalRetailValue: string; totalUnits: string }>("warehouse.valuation");
}

/** Что не успеет продаться до срока и что уже просрочено. */
export interface ExpirySummary {
  riskCount: number;
  riskSale: number;
  expiredCount: number;
  expiredSale: number;
}

export async function getExpirySummary(): Promise<ExpirySummary> {
  return trpcQuery<ExpirySummary>("warehouseReports.expiringSummary", { withinDays: 30 });
}
