import { createContext, use, useEffect, useRef, useState } from "react";
import { holdWork, pageStays, workFor } from "../lib/last-place";

/** Номер страницы в стопке: под ним хранится набранное на ней. Его раздаёт корень приложения. */
export const PageKey = createContext<string | null>(null);

/** Что было набрано на этой странице, когда телефон закрыл приложение; обычно — null. */
export function useBroughtBack<T extends object>(): T | null {
  const page = use(PageKey);
  const [work] = useState(() => (page === null ? null : workFor(page) ?? null));
  return work as T | null;
}

/**
 * Набранное здесь вернётся вместе со страницей, если телефон закроет приложение (lib/last-place).
 *
 * Черновик заказа и анкеты лежит на телефоне и так, но о нём спрашивают, а у
 * доставки и продажи с машины его нет вовсе. Здесь — ровно то, что было на экране.
 *
 * @param work undefined — ещё ничего не набрано: страница откроется, как в первый раз.
 *             null — страница своё отработала и закрывается: открыть ту, что под ней.
 */
export function useWorkAtHand(work: object | null | undefined): void {
  const page = use(PageKey);
  const now = useRef(work);
  useEffect(() => { now.current = work; });
  useEffect(() => (page === null ? undefined : holdWork(page, () => now.current)), [page]);
  const leaves = work === null;
  useEffect(() => { if (!leaves) pageStays(); }, [leaves]);
}
