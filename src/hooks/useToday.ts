import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { dayKey } from "../lib/dates";

/**
 * Часы телефона для экрана: какой сегодня день, который час, какая минута.
 * Экран перерисуется сам, когда ответ сменится, — и при возвращении в приложение.
 *
 * Просто new Date() при отрисовке брать нельзя: собранный код (React Compiler)
 * запоминает его один раз и больше не пересчитывает. Вкладки не размонтируются,
 * а со включённым слежением программа не закрывается сутками — утром «Мой день»
 * показывал вчерашние заказы и выручку как сегодняшние.
 */
const EVERY_MS = 30_000;

/** Часы одни на всё приложение: строк в списке десятки, и каждой свой таймер ни к чему. */
const watchers = new Set<() => void>();
let stop: (() => void) | undefined;

function run(): () => void {
  const tell = () => watchers.forEach(changed => changed());
  const sub = AppState.addEventListener("change", state => { if (state === "active") tell(); });
  const timer = setInterval(tell, EVERY_MS);
  return () => { sub.remove(); clearInterval(timer); };
}

function watch(changed: () => void): () => void {
  watchers.add(changed);
  stop ??= run();
  return () => {
    watchers.delete(changed);
    if (watchers.size > 0) return;
    stop?.();
    stop = undefined;
  };
}

const day = (): string => dayKey(new Date());
const hour = (): number => new Date().getHours();
const minute = (): number => Math.floor(Date.now() / 60_000) * 60_000;

/** Сегодняшнее число, «ГГГГ-ММ-ДД». */
export const useToday = (): string => useSyncExternalStore(watch, day);
/** Который час, 0–23. */
export const useHour = (): number => useSyncExternalStore(watch, hour);
/** Начало идущей минуты, мс: «просрочено» и «на связи» меняются сами, без ответа сервера. */
export const useMinute = (): number => useSyncExternalStore(watch, minute);
