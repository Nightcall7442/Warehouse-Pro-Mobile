// Хранилище — нативный модуль, в тестовой среде его нет; подмена общая,
// в jest.setup.js. Здесь подменяется только сетевой слой.
jest.mock("../api", () => ({
  createOrder: jest.fn(),
  markOutForDelivery: jest.fn(),
  markDelivered: jest.fn(),
  markFailed: jest.fn(),
  completeDelivery: jest.fn(),
}));

const { isRetryableError, shouldAutoSync } = require("../store/offline");
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Что попадает в офлайн-очередь и под чьим именем оттуда уходит.
 *
 * Две отдельные беды, обе из полевых условий.
 *
 * Первая: точки входа определяли «это сбой сети?» поиском подстроки
 * "status 5" в тексте ошибки. Axios пишет «Request failed with status code
 * 502» — между "status" и "5" стоит слово "code", и совпадения не было
 * НИКОГДА. При ответе шлюза заказ не попадал в очередь и терялся, а у курьера
 * пропадала отметка о доставке вместе с принятыми наличными.
 *
 * Вторая: телефон в поле часто общий. Агент сдавал смену, выходил из аккаунта,
 * сменщик входил — и очередь предыдущего уходила под ЕГО токеном. Сервер берёт
 * автора из сессии, поэтому заказы, выручка и комиссия записывались не тому
 * человеку.
 */

const MOBILE_ROOT = process.cwd();
const read = (p: string) => readFileSync(join(MOBILE_ROOT, p), "utf8");

describe("разбор ошибки: что считать сбоем доставки запроса", () => {
  it("502 от шлюза — повторяем", () => {
    // Тот самый текст, который писал axios и который старая проверка не ловила.
    expect(isRetryableError(new Error("Request failed with status code 502"))).toBe(true);
  });

  it("503 и 504 — тоже", () => {
    expect(isRetryableError({ response: { status: 503 } })).toBe(true);
    expect(isRetryableError({ response: { status: 504 } })).toBe(true);
  });

  it("обрыв связи и таймаут — повторяем", () => {
    expect(isRetryableError(new Error("Network request failed"))).toBe(true);
    expect(isRetryableError(new Error("timeout of 15000ms exceeded"))).toBe(true);
    expect(isRetryableError(new Error("ECONNRESET"))).toBe(true);
  });

  it("отказ сервера по существу — НЕ повторяем", () => {
    // Иначе заказ, отвергнутый по делу (нет товара, закрыт магазин), лёг бы в
    // очередь и всплывал бы снова и снова, а курьер считал бы его принятым.
    expect(isRetryableError({ serverRejected: true, trpcMessage: "Недостаточно товара" })).toBe(false);
    expect(isRetryableError({ response: { status: 400 } })).toBe(false);
    // 403 сюда больше не входит: клиент не отличает «заказ не ваш» от
    // «у организации кончилась подписка», а чужие записи отсеивает проверка
    // владельца выше. Подробности — в isRetryableError.
    expect(isRetryableError({ response: { status: 404 } })).toBe(false);
  });

  it("429 и 408 — повторяем, хотя это 4xx", () => {
    expect(isRetryableError({ response: { status: 429 } })).toBe(true);
    expect(isRetryableError({ response: { status: 408 } })).toBe(true);
  });
});

// Экраны ошибок сами не разбирают: заказ, визит и доставку ведёт одна очередь (send-lane.test).

describe("записи очереди помечены автором", () => {
  const src = read("src/store/offline.ts");

  // Отказ очереди без хозяина проверяется поведением: keep-own-work.test,
  // «без хозяина ни одна очередь запись не берёт».
  it("у записи есть поле хозяина", () => {
    expect(src).toMatch(/ownerId\?: number/);
  });

  it("чужая запись не отправляется", () => {
    // Главное условие: сервер записывает автора из сессии, поэтому отправить
    // чужую запись — значит приписать её не тому человеку.
    expect(shouldAutoSync({ synced: false, ownerId: 5 }, 10)).toBe(false);
    expect(shouldAutoSync({ synced: false, ownerId: 10 }, 10)).toBe(true);
  });

  it("вошедший ещё неизвестен (холодный старт) — запись с владельцем ждёт", () => {
    // Проход стартовал раньше, чем сессия прочиталась с диска: пользователя
    // нет, а запись уходила под тем токеном, который окажется первым. На общем
    // телефоне это заказы агента А на счету агента Б.
    expect(shouldAutoSync({ synced: false, ownerId: 5 }, undefined)).toBe(false);
  });

  it("запись без владельца — ничья: не уходит ни под кем", () => {
    // Решение владельца 28.09.2026. Без хозяина запись ложилась после 401 и
    // уходила под первым вошедшим — на сменном телефоне под сменщиком.
    // Записям прежних сборок хозяина даёт adoptOwnerless (keep-own-work.test).
    expect(shouldAutoSync({ synced: false }, 10)).toBe(false);
    expect(shouldAutoSync({ synced: false }, undefined)).toBe(false);
    expect(shouldAutoSync({ synced: false, ownerId: 10, retryable: false }, 10)).toBe(false);
  });

  it("выход из аккаунта чистит кэши, но не очередь", () => {
    const auth = read("src/store/auth.ts");
    expect(auth).toContain("clearUserScopedCaches");
    // Черновики не стираются, а разделены по человеку (lib/user-draft); при
    // конце сессии уходят только старые ключи без человека — sweepDrafts.
    for (const key of ["cached_products", "recent_shops", "sweepDrafts"]) {
      expect(auth).toContain(key);
    }
    // Очереди отправки трогать нельзя: это несделанная работа.
    expect(auth).not.toContain("pending_orders");
    expect(auth).not.toContain("pending_delivery_actions");
  });
});

describe("сбой загрузки не выглядит как пустой день", () => {
  // Доставки — courier-route и route-stays-offline: на самом экране.
  it("экран плана отличает ошибку от отсутствия визитов", () => {
    const src = read("app/(tabs)/plan.tsx");
    expect(src).toContain("plansError");
    expect(src).toContain("Не удалось загрузить план");
  });

  it("несохранённая отметка визита показывается агенту", () => {
    // Молчание здесь стоило агенту KPI: посещаемость весит 30%, а отметки
    // просто не доходили. Поведение — в plan-screen.test.
    expect(read("app/(tabs)/plan.tsx")).toContain("useVisitMark()");
    expect(read("src/hooks/useVisitMark.ts")).toContain("Отметка не сохранена: ${why}");
  });
});

describe("напоминания о визитах", () => {
  const src = read("src/hooks/useVisitReminders.ts");

  it("не сносят все уведомления приложения", () => {
    // cancelAllScheduledNotificationsAsync убирал в том числе чужие
    // уведомления — например, пуши о назначенных доставках.
    // Ищется ВЫЗОВ, а не упоминание: имя осталось в комментарии как
    // объяснение прежнего поведения.
    expect(src).not.toMatch(/cancelAllScheduledNotificationsAsync\(/);
  });

  it("не раскладываются с шагом в пять минут от «сейчас»", () => {
    // У плана визита есть только дата, времени нет — «напомнить заранее»
    // данные не поддерживают. Прежний код рассылал по уведомлению на визит
    // подряд, и агент за рулём получал их каждые пять минут.
    expect(src).not.toMatch(/idx \+ 1\) \* 5 \* 60 \* 1000/);
  });

  it("одно уведомление с постоянным идентификатором", () => {
    // Постоянный идентификатор заменяет прежнее уведомление, поэтому
    // повторный запуск эффекта не плодит копии.
    expect(src).toContain("REMINDER_ID");
    expect(src).toContain("identifier: REMINDER_ID");
  });

  it("эффект зависит от числа, а не от массива планов", () => {
    // На массиве эффект перезапускался при каждом обновлении запроса — в том
    // числе после каждой отметки «Посещён», которая его инвалидирует.
    // t из useT — функция языка: меняется только при переключении языка,
    // а не при каждом ответе запроса, и массива планов в зависимостях нет.
    expect(src).toMatch(/[isAuthenticated, plannedCount(, t)?]/);
  });
});

describe("длинные списки виртуализированы", () => {
  it("магазины рисуются FlatList, а не ScrollView с map", () => {
    const src = read("app/(tabs)/shops.tsx");
    // Шестьсот карточек разом — это ещё и шестьсот параллельных запросов за
    // фотографиями по сотовой сети, ради шести видимых.
    expect(src).toMatch(/<Animated\.FlatList\s+ref=\{listRef\} data=\{rows\}/);
    expect(src).not.toMatch(/\{(rows|all|shops)\.map\(/);
  });
});
