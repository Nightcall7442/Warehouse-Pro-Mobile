import { useMemo, useState } from "react";
import type { PayWay } from "../api";
import { tt } from "../i18n";
import { agreedWay, handoverInput, summaryOf, type Handover, type HandoverForm, type HandoverSummary } from "../lib/handover";
import { clampQty, parseAmount } from "../lib/order-money";
import { useCloseScreen } from "./useCloseScreen";
import { useDeliveryMark } from "./useDeliveryMark";
import { useLeaveGuard } from "./useLeaveGuard";
import { useBroughtBack, useWorkAtHand } from "./useWorkAtHand";

type Draft = Omit<HandoverForm, "way"> & { way: PayWay | null };

const EMPTY: Draft = { taken: "all", given: null, sum: "", way: null, due: null, reason: null, returned: {}, notes: "" };

export interface HandoverState {
  form: HandoverForm;
  summary: HandoverSummary;
  set: (change: Partial<HandoverForm>) => void;
  /** Количество возврата как набрано: «1,» — это начало «1,5». */
  typeBack: (itemId: number, max: number, text: string) => void;
  stepBack: (itemId: number, max: number, by: number) => void;
  sending: boolean;
  send: () => Promise<void>;
}

/** Ответы курьера у двери и отправка. Не записалось или не принято — форма остаётся на месте. */
export function useHandoverForm(order: Handover, back: boolean): HandoverState {
  const close = useCloseScreen();
  const { complete, busy } = useDeliveryMark();
  const sending = busy.has(order.id);
  const [first] = useState<Draft>(() => ({ ...EMPTY, taken: back ? "part" : "all" }));
  const was = useBroughtBack<Draft>();
  const [draft, setDraft] = useState(was ?? first);
  /** Отметка записана: страница закрывается, второй раз сдавать нечего. */
  const [handed, setHanded] = useState(false);
  // Способ, о котором договорились, приходит вместе с заказом — а тот бывает позже экрана.
  const form = useMemo((): HandoverForm => ({ ...draft, way: draft.way ?? agreedWay(order) }), [draft, order]);
  const summary = useMemo(() => summaryOf(order, form), [order, form]);

  const typed = draft.taken !== first.taken || draft.given !== null || Boolean(draft.due || draft.reason || draft.notes.trim()) || Object.values(draft.returned).some(v => parseAmount(v) > 0);
  const leave = useLeaveGuard(typed && !sending);
  useWorkAtHand(sending || handed ? null : typed ? draft : undefined);

  const set = (change: Partial<HandoverForm>) => setDraft(prev => ({ ...prev, ...change }));
  const putBack = (itemId: number, text: (was: string | undefined) => string) => setDraft(prev => ({ ...prev, returned: { ...prev.returned, [itemId]: text(prev.returned[itemId]) } }));

  const send = async () => {
    if (sending || summary.problem) return;
    const done = summary.refused ? tt("Записано: вернули всё", "Yozildi: hammasi qaytdi") : form.taken === "part" ? tt("Доставлено, часть вернули", "Yetkazildi, bir qismi qaytdi") : tt("Доставлено!", "Yetkazildi!");
    // Закрытый экран курьер прочитал бы как «всё в порядке».
    if (!await complete(order, handoverInput(order, form), done)) return;
    setHanded(true);
    leave();
    close();
  };

  return {
    form, summary, set, sending, send,
    typeBack: (itemId, max, text) => {
      if (!/^\d*[.,]?\d{0,2}$/.test(text)) return;
      putBack(itemId, () => (parseAmount(text) > max ? String(max) : text));
    },
    stepBack: (itemId, max, by) => putBack(itemId, was => String(Math.round(clampQty(clampQty(was, max) + by, max) * 100) / 100)),
  };
}
