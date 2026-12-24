import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { findByBarcode, type Product } from "../api";
import { findScanned } from "../lib/cart";
import { haptic } from "../lib/haptics";

export type Scanned =
  | { kind: "looking"; code: string }
  | { kind: "found"; code: string; product: Product }
  | { kind: "missing"; code: string }
  | { kind: "failed"; code: string; error: unknown };

/** Код → товар: сначала каталог в телефоне, и только незнакомый код спрашивается у сервера. */
export function useScannedProduct(products: readonly Product[] | undefined) {
  const qc = useQueryClient();
  const [scanned, setScanned] = useState<Scanned | null>(null);
  // Поднесли следующий товар, пока сервер думал о прежнем, — его ответ уже не нужен.
  const turn = useRef(0);

  const look = useCallback(async (code: string) => {
    const mine = ++turn.current;
    const settle = (next: Scanned) => {
      if (mine !== turn.current) return;
      haptic(next.kind === "found" ? "success" : "error");
      setScanned(next);
    };
    const here = findScanned(products ?? [], code);
    if (here) { settle({ kind: "found", code, product: here }); return; }
    setScanned({ kind: "looking", code });
    try {
      const found = await findByBarcode(code);
      settle(found ? { kind: "found", code, product: found } : { kind: "missing", code });
      // Сервер товар знает, а телефон — нет: список в телефоне устарел.
      if (found) void qc.invalidateQueries({ queryKey: ["products"] });
    } catch (error) {
      settle({ kind: "failed", code, error });
    }
  }, [products, qc]);

  const clear = useCallback(() => { turn.current++; setScanned(null); }, []);
  return { scanned, look, clear };
}
