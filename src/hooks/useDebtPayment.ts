import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { MyDebt } from "../api";
import { useT } from "../i18n";
import { errorText } from "../lib/error-text";
import { haptic } from "../lib/haptics";
import { ownerOrThrow, reportNotQueued } from "../lib/offline-guard";
import { sumText } from "../lib/order-money";
import { whyWaiting } from "../lib/send-error";
import { formatMoney } from "../store/branding";
import { useDebtQueue, type NewPayment } from "../store/debt-queue";
import { notify } from "../store/toast";

/** Сколько агент ждёт ответа у прилавка. Дальше оплата уходит без него. */
const PATIENCE_MS = 10_000;

/** Собранный долг: сначала на телефон, потом на сервер. */
export function useDebtPayment() {
  const t = useT();
  const qc = useQueryClient();
  const running = useRef(false);
  const [paying, setPaying] = useState(false);

  /** true — записано, окно можно закрывать; false — поправить и нажать ещё раз. */
  const pay = useCallback(async (parts: readonly NewPayment[]): Promise<boolean> => {
    if (running.current || parts.length === 0) return false;
    let ownerId: number;
    try { ownerId = ownerOrThrow(); }
    catch (e) { haptic("error"); notify.error(errorText(e)); return false; }

    running.current = true;
    setPaying(true);
    try {
      const outcomes = await useDebtQueue.getState().submit(parts, ownerId, { patience: PATIENCE_MS });
      const of = (result: string) => parts.filter((_, i) => outcomes[i].result === result);
      const sent = of("sent"), refused = of("refused");
      // Список перечитается сам, но не мгновенно: за эту секунду долг не должен стоять прежним.
      if (sent.length > 0) qc.setQueryData<MyDebt[]>(["myDebts"], old => old?.map(d => without(d, sent)));

      const lost = of("lost");
      if (lost.length > 0) { reportNotQueued(t("Оплата", "To'lov")); return lost.length < parts.length; }
      if (refused.length > 0) {
        const first = outcomes.find(o => o.result === "refused");
        const why = first?.result === "refused" ? first.why : "";
        haptic("error");
        notify.error(parts.length > 1 ? `${refused.map(p => p.order.number).join(", ")}: ${why}` : why);
        // Часть суммы уже записана: оставить окно с прежней суммой — значит предложить принять её второй раз.
        return refused.length < parts.length;
      }
      const late = outcomes.find(o => o.result === "waiting");
      if (late?.result === "waiting") {
        const why = whyWaiting(late.failure, late.why);
        notify.info(t(`${why} — оплата сохранена и уйдёт сама. Второй раз не вводите.`, `${why} — to'lov saqlandi va o'zi yuboriladi. Qayta kiritmang.`));
        return true;
      }
      const sum = formatMoney(parts.reduce((acc, p) => acc + p.amount, 0));
      haptic("success");
      notify.success(t(`Принято ${sum} · ${parts[0].shop.name}`, `Qabul qilindi: ${sum} · ${parts[0].shop.name}`));
      return true;
    } finally {
      running.current = false;
      setPaying(false);
    }
  }, [qc, t]);

  return { paying, pay };
}

function without(debt: MyDebt, sent: readonly NewPayment[]): MyDebt {
  const mine = sent.filter(p => p.order.id === debt.orderId);
  if (mine.length === 0) return debt;
  const sum = mine.reduce((acc, p) => acc + p.amount, 0), cash = mine.reduce((acc, p) => acc + (p.method === "cash" ? p.amount : 0), 0);
  return { ...debt, remaining: sumText(Math.max(0, Number(debt.remaining) - sum)), inHand: sumText((Number(debt.inHand) || 0) + cash) };
}
