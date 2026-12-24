/**
 * Почему запрос не прошёл — и повторять ли его.
 *
 * По этому решают все очереди телефона. Ошибка дорога в обе стороны: «отказано
 * навсегда» вместо «нет связи» — и человек набирает заказ заново, уже с другим
 * ключом, то есть в офисе два одинаковых; наоборот — мёртвая запись шлётся
 * вечно, а человек думает, что она вот-вот уйдёт.
 */
import { tt } from "../i18n";

export type Failure =
  /** Ответа не было вовсе: нет связи, вышло время. */
  | "offline"
  /** Ответ есть, но запись не рассматривали: сервер перезапускается или перегружен. */
  | "busy"
  /** Вход истёк: уйдёт, когда человек войдёт снова. */
  | "signin"
  /** Сервер споткнулся именно на этой записи — за ней могут стоять исправные. */
  | "broken"
  /**
   * Нет прав. То же самое сервер отвечает, когда у организации кончилась
   * подписка: после продления работа должна уйти сама, поэтому это не отказ.
   */
  | "denied"
  /** Сервер рассмотрел и отказал: нет товара, магазин закрыт. Повтор ничего не изменит. */
  | "refused";

interface SendError {
  message?: string;
  serverRejected?: boolean;
  trpcMessage?: string;
  trpcData?: { failure?: unknown };
  response?: { status?: number; data?: { error?: { json?: { message?: string } } | string } };
}

/**
 * Слова, которыми сервер прежней версии называл собственный сбой. Приходили они
 * так же, как отказ по существу, и минутная неполадка хоронила всю очередь.
 * Новый сервер помечает сбой сам (trpcData.failure).
 */
const CRASHED = /^(Внутренняя ошибка сервера|Serverda ichki xatolik|Не удалось проверить сессию)/;

function crashed(err: SendError): boolean {
  const body = err.response?.data?.error;
  const said = typeof body === "object" ? body?.json?.message : undefined;
  return [said, err.trpcMessage, err.message].some(text => typeof text === "string" && CRASHED.test(text));
}

export function failureOf(e: unknown): Failure {
  const err = (e ?? {}) as SendError;
  const marked = err.trpcData?.failure;
  if (marked === "busy" || marked === "broken") return marked;

  // Конверт tRPC: запрос дошёл до обработчика, и тот ответил сам.
  const answered = Boolean(err.serverRejected || err.trpcMessage);
  const verdict = (): Failure => (crashed(err) ? "broken" : "refused");

  const status = err.response?.status;
  if (typeof status === "number") {
    // Раньше конверта: 401 приходит в нём же, и истёкший за ночь вход хоронил
    // все заказы смены.
    if (status === 401) return "signin";
    if (status === 408 || status === 429) return "busy";
    if (status === 403) return "denied";
    // Шлюз и перезапуск: до обработчика не дошло, что бы ни лежало в теле.
    if (status === 502 || status === 503 || status === 504) return "busy";
    if (answered) return verdict();
    return status >= 500 ? "busy" : "refused";
  }
  if (answered) return verdict();
  if (!(e instanceof Error)) return "refused";

  const text = e.message.toLowerCase();
  if (/network|timeout|fetch|econnrefused|econnreset|aborted/.test(text)) return "offline";
  // Ошибка, потерявшая сам ответ: axios пишет «Request failed with status code 502».
  return /status(?: code)? 5\d\d/.test(text) ? "busy" : "refused";
}

/** Есть смысл отправить ещё раз. */
export function isRetryableError(e: unknown): boolean {
  return failureOf(e) !== "refused";
}

/** После такого остальные записи не пробуем: их ждёт то же самое. */
export function stopsPass(failure: Failure): boolean {
  return failure === "offline" || failure === "busy" || failure === "signin";
}

/** Почему запись ещё на телефоне — человеку. Слова сервера, если он их сказал, показывают отдельно. */
export function waitingText(failure: Failure | undefined): string {
  switch (failure) {
    case "offline": return tt("Нет связи — отправим сами", "Aloqa yo'q — o'zimiz yuboramiz");
    case "busy": return tt("Сервер не ответил — отправим сами", "Server javob bermadi — o'zimiz yuboramiz");
    case "signin": return tt("Вход истёк — отправим, когда вы войдёте снова", "Sessiya tugagan — qayta kirganingizda yuboramiz");
    case "broken": return tt("На сервере ошибка — попробуем ещё раз сами", "Serverda xatolik — o'zimiz qayta urinamiz");
    default: return tt("Ожидает отправки", "Yuborish kutilmoqda");
  }
}

/** Почему не ушло сразу — начало сообщения «… — отметка сохранена и уйдёт сама». slow — ответа ещё нет. */
export function whyWaiting(failure: Failure | "slow", why = ""): string {
  switch (failure) {
    case "slow": return tt("Связь слабая", "Aloqa sust");
    case "busy": return tt("Сервер не отвечает", "Server javob bermayapti");
    case "signin": return tt("Вход истёк", "Sessiya tugagan");
    case "broken": return tt("На сервере ошибка", "Serverda xatolik");
    case "denied": return why.replace(/\.$/, "") || tt("Сервер не принял", "Server qabul qilmadi");
    default: return tt("Нет связи", "Aloqa yo'q");
  }
}
