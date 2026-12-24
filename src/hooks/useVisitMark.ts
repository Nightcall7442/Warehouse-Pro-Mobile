import { useCallback, useRef, useState } from "react";
import { Platform } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import type { NoOrderChoice, Plan } from "../api";
import { tt } from "../i18n";
import { errorText } from "../lib/error-text";
import { haptic } from "../lib/haptics";
import { forgetShot, rememberShot } from "../lib/lost-shot";
import { ownerOrThrow } from "../lib/offline-guard";
import { takePhoto } from "../lib/pick-photo";
import { markInPlans } from "../lib/plan-marks";
import { whyWaiting } from "../lib/send-error";
import { sendVisitPing } from "../lib/visit-ping";
import { notify } from "../store/toast";
import { photoLostText, useVisitQueue, type NewVisit } from "../store/visit-queue";

export interface VisitMark {
  /** Готово, отложить, вернуть в план. */
  mark: (plan: Plan, status: Plan["status"], choice?: NoOrderChoice) => Promise<void>;
  /** Снять фото и закрыть визит им. */
  markWithPhoto: (plan: Plan, choice?: NoOrderChoice) => Promise<void>;
  /** Визиты, отметка которых сейчас уходит. */
  busy: ReadonlySet<number>;
}

const REJECTED = (why: string) => tt(`Отметка не сохранена: ${why}`, `Belgi saqlanmadi: ${why}`);
/** iOS не откроет камеру, пока закрывается окно с вопросом «почему без заказа». */
const SHEET_AWAY_MS = 350;
/** Сколько ждать ответа на глазах у человека. Дальше отметка уходит без него: его ждёт следующий магазин. */
const PATIENCE_MS = 8_000;

/**
 * Отметка визита — одна на все экраны.
 *
 *  • Сначала на телефон, потом на сервер (store/visit-queue): закроется
 *    приложение посреди отправки — отметка уйдёт сама. Отказ сервера по существу
 *    — вслух, со словами сервера.
 *  • Кто вошёл — до запроса: ответ 401 обнуляет вошедшего раньше, чем отметка
 *    дойдёт до очереди (lib/offline-guard).
 *  • Второе касание, пока идёт первое, не считается: на медленной связи визит
 *    уходил дважды.
 *  • Список меняется сразу; перечитывает его AutoSync, как после любой отправки.
 *  • «Посещён» сам ставит точку на карту начальника — и без связи тоже: иначе
 *    проверка на подлог считала визит подозрительным. Точка не задерживает
 *    отметку и не отменяет её (lib/visit-ping).
 */
export function useVisitMark(): VisitMark {
  const qc = useQueryClient();
  const running = useRef(new Set<number>());
  const [busy, setBusy] = useState<ReadonlySet<number>>(() => new Set());

  const once = useCallback(async (planId: number, work: () => Promise<void>) => {
    if (running.current.has(planId)) return;
    running.current.add(planId);
    setBusy(new Set(running.current));
    try { await work(); }
    finally {
      running.current.delete(planId);
      setBusy(new Set(running.current));
    }
  }, []);

  const send = useCallback(async (plan: Plan, visit: Omit<NewVisit, "planId">) => {
    const { status, noOrder } = visit;
    const photo = Boolean(visit.photoUri);
    const outcome = await useVisitQueue.getState().submit(
      { ...visit, planId: plan.id, shopName: plan.shopName ?? undefined },
      { patience: PATIENCE_MS, onSaved: () => { void forgetShot(); } },
    );
    if (outcome.result === "refused" || outcome.result === "lost") {
      haptic("error");
      notify.error(outcome.result === "refused" ? REJECTED(outcome.why)
        : tt(`Отметка не сохранена: на телефоне нет места. ${outcome.why}`, `Belgi saqlanmadi: telefonda joy yo'q. ${outcome.why}`));
      return;
    }
    if (status === "visited") void sendVisitPing();
    if (outcome.result === "waiting") {
      const why = whyWaiting(outcome.failure, outcome.why);
      notify.info(photo ? tt(`${why} — фото и отметка сохранены и уйдут сами`, `${why} — rasm va belgi saqlandi, o'zi yuboriladi`)
        : tt(`${why} — отметка сохранена и уйдёт сама`, `${why} — belgi saqlandi, o'zi yuboriladi`));
      return;
    }
    markInPlans(qc, plan.id, status, noOrder);
    if (outcome.value.photoLost) notify.warning(photoLostText());
    else if (photo) notify.success(tt("Фото отправлено, визит отмечен", "Rasm yuborildi, tashrif belgilandi"));
  }, [qc]);

  const mark = useCallback((plan: Plan, status: Plan["status"], choice?: NoOrderChoice) => once(plan.id, async () => {
    try { await send(plan, { status, noOrder: choice, ownerId: ownerOrThrow() }); }
    catch (e) { haptic("error"); notify.error(REJECTED(errorText(e))); }
  }), [once, send]);

  const markWithPhoto = useCallback((plan: Plan, choice?: NoOrderChoice) => once(plan.id, async () => {
    let ownerId: number;
    try { ownerId = ownerOrThrow(); }
    catch (e) { notify.error(errorText(e)); return; }

    if (Platform.OS === "ios" && choice) await new Promise(resolve => setTimeout(resolve, SHEET_AWAY_MS));
    await rememberShot({ planId: plan.id, ownerId, choice });
    const uri = await takePhoto();
    if (!uri) { await forgetShot(); return; }
    await send(plan, { status: "visited", photoUri: uri, noOrder: choice, ownerId });
  }), [once, send]);

  return { mark, markWithPhoto, busy };
}
