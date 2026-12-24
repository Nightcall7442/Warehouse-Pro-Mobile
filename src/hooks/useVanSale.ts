import { useCallback, useRef, useState } from "react";
import { useT } from "../i18n";
import { errorText } from "../lib/error-text";
import { haptic } from "../lib/haptics";
import { ownerOrThrow, reportNotQueued } from "../lib/offline-guard";
import { whyWaiting } from "../lib/send-error";
import { formatMoney } from "../store/branding";
import { notify } from "../store/toast";
import { useVanQueue, type NewSale } from "../store/van-queue";

/** Сколько водитель ждёт ответа у прилавка. Дальше продажа уходит без него. */
const PATIENCE_MS = 10_000;

/** Продажа с машины: сначала на телефон, потом на сервер. */
export function useVanSale() {
  const t = useT();
  const running = useRef(false);
  const [selling, setSelling] = useState(false);

  /** true — продажа записана, экран можно закрывать; false — поправить и нажать ещё раз. */
  const sell = useCallback(async (sale: NewSale): Promise<boolean> => {
    if (running.current) return false;
    let ownerId: number;
    try { ownerId = ownerOrThrow(); }
    catch (e) { haptic("error"); notify.error(errorText(e)); return false; }

    running.current = true;
    setSelling(true);
    try {
      const outcome = await useVanQueue.getState().submit(sale, ownerId, { patience: PATIENCE_MS });
      if (outcome.result === "sent") {
        const { orderNumber, total } = outcome.value;
        haptic("success");
        notify.success(t(`Продано: ${orderNumber}, ${formatMoney(total)}`, `Sotildi: ${orderNumber}, ${formatMoney(total)}`));
        return true;
      }
      if (outcome.result === "waiting") {
        const why = whyWaiting(outcome.failure, outcome.why);
        notify.info(t(`${why} — продажа сохранена и уйдёт сама. Второй раз не вводите.`, `${why} — sotuv saqlandi va o'zi yuboriladi. Qayta kiritmang.`));
        return true;
      }
      if (outcome.result === "lost") { reportNotQueued(t("Продажа", "Sotuv")); return false; }
      haptic("error");
      notify.error(outcome.why);
      return false;
    } finally {
      running.current = false;
      setSelling(false);
    }
  }, [t]);

  return { selling, sell };
}
