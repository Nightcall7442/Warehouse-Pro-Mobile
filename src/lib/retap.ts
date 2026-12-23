/**
 * Нажали на вкладку, которая и так открыта, — список едет в начало.
 *
 * Так устроены системные приложения, и рука этого ждёт: до верха длинного
 * списка иначе надо листать. Слушает только открытый экран (см.
 * useScrollTopOnFocus) — остальные вкладки живы, но их это не касается.
 */
const waiting = new Set<() => void>();

export function onRetap(run: () => void): () => void {
  waiting.add(run);
  return () => { waiting.delete(run); };
}

export function retap(): void {
  for (const run of [...waiting]) run();
}
