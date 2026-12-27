/**
 * Экран уже нарисован — можно начинать то, что надолго займёт телефон.
 *
 * Два кадра: в первом телефон собирает экран, во втором он уже стоит.
 */
import { useEffect, useState } from "react";

export function afterDrawn(run: () => void): () => void {
  let next = 0;
  const first = requestAnimationFrame(() => { next = requestAnimationFrame(run); });
  return () => { cancelAnimationFrame(first); cancelAnimationFrame(next); };
}

export function useDrawn(): boolean {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => afterDrawn(() => setDrawn(true)), []);
  return drawn;
}
