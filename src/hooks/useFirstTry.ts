import { useEffect, useState } from "react";

const HUSH_MS = 2_500;

/**
 * Первый ответ ещё едет, и отказов не было.
 *
 * Отложенная копия читается с диска раньше, чем отвечает сервер, и экран на
 * каждом открытии успевал мигнуть «Обновить не удалось». Первые секунды
 * молчим; дольше — человек уже работает с тем, что видит, и должен знать, что
 * это такое.
 *
 * @param key Чего ждём: у другого магазина — ожидание своё.
 */
export function useFirstTry({ isLoading, failureCount }: { isLoading: boolean; failureCount: number }, key: string | number = ""): boolean {
  const first = isLoading && failureCount === 0;
  const [tired, setTired] = useState<string | number | null>(null);
  useEffect(() => {
    if (!first) return;
    const timer = setTimeout(() => setTired(key), HUSH_MS);
    return () => clearTimeout(timer);
  }, [first, key]);
  return first && tired !== key;
}
