import { useCallback, useRef } from "react";
import { barcodeKey } from "../lib/barcode";

/** Кода не видно столько — значит, коробку убрали, и он читается заново. */
const GONE_MS = 1_500;
/** Пока телефон ведут от коробки к коробке, в кадр попадает и соседняя. */
const NEXT_MS = 700;

/**
 * Камера отдаёт код по много раз в секунду. Наружу он выходит один раз, сколько
 * бы коробку ни держали в кадре, и снова — когда её убрали и поднесли опять.
 * Два кода рядом тоже выходят по разу, а не чередуются без конца.
 */
export function useScanGate(onCode: (code: string) => void): (read: { data: string }) => void {
  const seen = useRef(new Map<string, number>());
  const took = useRef(0);

  return useCallback(({ data }: { data: string }) => {
    const key = barcodeKey(data);
    if (!key) return;
    const now = Date.now();
    const before = seen.current.get(key);
    if (before !== undefined && now - before < GONE_MS) { seen.current.set(key, now); return; }
    // Рано для следующего: не запоминаем, иначе он так и останется «уже виденным».
    if (now - took.current < NEXT_MS) return;
    seen.current.set(key, now);
    took.current = now;
    onCode(data.trim());
  }, [onCode]);
}
