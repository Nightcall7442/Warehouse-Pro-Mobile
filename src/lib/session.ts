/**
 * Ключ входа: живёт месяц и продлевается сам.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * Продлевали только при запуске и только в последние сутки из тридцати. Телефон
 * держит приложение открытым неделями — и однажды вход кончался посреди смены,
 * у прилавка. А ждали продления без срока: на плохой связи приложение после
 * запуска стояло пустым минутами.
 *
 * Теперь — с половины срока, при запуске и при возвращении в приложение, и
 * экран этого не ждёт.
 */
import { API_BASE } from "../api";
import { SecureStore } from "../storage";

const KEY = "session_token";
const TRY_MS = 10_000;
/** Прежний ключ сервер гасит через минуту после выдачи нового: потерялся ответ — переспросить надо раньше. */
const AGAIN_MS = [2_000, 5_000, 10_000];
const DAY_MS = 24 * 3_600_000;

/** Ключ входа; null — не вошёл, undefined — не прочитался (у iPhone с погашенным экраном хранилище заперто). */
export async function sessionKey(): Promise<string | null | undefined> {
  try { return await SecureStore.getItemAsync(KEY); } catch { return undefined; }
}

/** Прошла ли половина срока. Не разобрали ключ — не трогаем: решит сервер. */
export function isHalfSpent(key: string, now = Date.now()): boolean {
  try {
    const { iat, exp } = JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { iat?: number; exp?: number };
    if (!exp) return false;
    return exp * 1000 - now < (iat ? (exp - iat) * 500 : DAY_MS);
  } catch {
    return false;
  }
}

/** Новый ключ; null — сервер отказал; undefined — ответа не было. */
async function askForNext(key: string): Promise<string | null | undefined> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TRY_MS);
  try {
    const res = await fetch(`${API_BASE}/api/refresh-token`, {
      method: "POST", signal: abort.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    });
    if (res.status >= 500) return undefined;
    const token = res.ok ? ((await res.json()) as { token?: unknown } | null)?.token : null;
    return typeof token === "string" ? token : null;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

async function renew(): Promise<void> {
  const key = await sessionKey();
  if (!key || !isHalfSpent(key)) return;
  for (let turn = 0; ; turn++) {
    const next = await askForNext(key);
    // Пока спрашивали, человек мог выйти, войти заново или сменить пароль — его нынешний ключ важнее.
    if ((await sessionKey()) !== key) return;
    if (next) { await SecureStore.setItemAsync(KEY, next).catch(() => {}); return; }
    if (next === null || turn >= AGAIN_MS.length) return;
    await new Promise(resolve => { setTimeout(resolve, AGAIN_MS[turn]); });
  }
}

let renewing: Promise<void> | null = null;

/** Продлить вход, если пора. Продления не случилось — не беда: прежний ключ ещё жив. */
export function renewSession(): Promise<void> {
  return (renewing ??= renew().finally(() => { renewing = null; }));
}
