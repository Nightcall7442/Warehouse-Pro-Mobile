import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { clearUserDraft, saveUserDraft, type DraftSlot } from "../lib/user-draft";

const PAUSE_MS = 2_000;

interface AutoDraft {
  /** Работа легла в очередь отправки: черновик стёрт и больше не пишется. */
  sent: () => void;
  /** Не принято или не записалось: набранное снова черновик. */
  back: () => void;
  /** Продолжили черновик, лежавший здесь: он переезжает, а не остаётся вторым. */
  continued: (from: DraftSlot) => void;
}

/**
 * Черновик пишется сам: через две секунды после правки и сразу, если с экрана
 * ушли или приложение свернули — камера открывается поверх него, и телефон с
 * малой памятью закрывает нас, пока человек снимает.
 *
 * Две секунды терялись всегда: закрыл экран сразу после правки — последней
 * строки в черновике нет. А черновик, не стёртый до отправки, предлагали потом
 * ещё раз, и магазин получал второй такой же заказ.
 *
 * @param draft null — записывать нечего. Объект должен меняться только вместе с набранным.
 * @param touched Правил ли его человек. Нет — черновик, начатый этим заходом,
 *                при уходе убирается: корзина или скан, из которых он взят, на месте.
 * @param onKept Человек ушёл, а набранное осталось на телефоне — есть что ему сказать.
 */
export function useAutoDraft<T extends object>(slot: DraftSlot | null, draft: T | null, touched: boolean, onKept?: () => void): AutoDraft {
  const now = useRef({ slot, draft, touched, onKept });
  useEffect(() => { now.current = { slot, draft, touched, onKept }; });
  /** Куда этот заход уже писал. */
  const written = useRef<DraftSlot | null>(null);
  const done = useRef(false);

  const write = useCallback(async (): Promise<boolean> => {
    const { slot: to, draft: work } = now.current;
    if (done.current || !to || !work) return false;
    const before = written.current;
    written.current = to;
    // Магазин сменили — черновик переехал с ним: второй такой же предложили бы ещё раз.
    if (before && before.key !== to.key) await clearUserDraft(before);
    return saveUserDraft(to, work);
  }, []);

  useEffect(() => {
    if (!slot || !draft) return;
    const timer = setTimeout(() => { void write(); }, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [slot, draft, write]);

  useEffect(() => {
    const app = AppState.addEventListener("change", state => { if (state !== "active" && now.current.touched) void write(); });
    return () => app.remove();
  }, [write]);

  useEffect(() => () => {
    if (done.current) return;
    const { touched: changed, onKept: kept } = now.current;
    if (changed) void write().then(saved => { if (saved) kept?.(); });
    else void clearUserDraft(written.current);
  }, [write]);

  const sent = useCallback(() => {
    done.current = true;
    const { slot: here } = now.current;
    void clearUserDraft(here);
    // Продолженный черновик лежит ещё на прежнем месте: переехать не успел.
    if (written.current && written.current.key !== here?.key) void clearUserDraft(written.current);
  }, []);
  const back = useCallback(() => {
    done.current = false;
    void write();
  }, [write]);

  const continued = useCallback((from: DraftSlot) => { written.current = from; }, []);

  return { sent, back, continued };
}
