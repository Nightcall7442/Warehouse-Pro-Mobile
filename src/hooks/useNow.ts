import { useEffect, useState } from "react";

/**
 * Который час — и сам идёт вперёд.
 *
 * «2 мин назад» считалось при отрисовке: связь пропала, ответов больше нет — и
 * полчаса спустя на экране всё ещё «2 мин назад» и зелёная метка.
 */
export function useNow(every: number, running = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    // Вернулись на экран — сразу правда, а не через полминуты.
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, every);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [every, running]);
  return now;
}
