import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "../i18n";
import { ask } from "../lib/ask";
import { errorText } from "../lib/error-text";
import { haptic } from "../lib/haptics";
import { dropPhoto, keepPhoto } from "../lib/keep-photo";
import { sayAllIsHere } from "../lib/last-place";
import { forgetShot, rememberShot } from "../lib/lost-shot";
import { ownerOrThrow } from "../lib/offline-guard";
import { choosePhotos, takePhoto } from "../lib/pick-photo";
import { markInPlans } from "../lib/plan-marks";
import { plural } from "../lib/plural";
import { isHere } from "../lib/queue-owner";
import { EMPTY_REPORT, isFilled, reportFrom, reportOf, type ReportDraft, type SavedReport } from "../lib/report-draft";
import { isRetryableError, whyWaiting } from "../lib/send-error";
import { sendPhoto } from "../lib/send-photo";
import { clearUserDraft, loadUserDraft, visitDraftSlot } from "../lib/user-draft";
import { sendVisitPing } from "../lib/visit-ping";
import { useAuthStore } from "../store/auth";
import { notify } from "../store/toast";
import { photoLostText, useVisitQueue, type ReportPhoto } from "../store/visit-queue";
import { useAutoDraft } from "./useAutoDraft";
import { useBroughtBack, useWorkAtHand } from "./useWorkAtHand";

/** Больше снимков сервер в одном отчёте не примет. */
export const PHOTOS_MAX = 20;
/** Сколько ждать ответа у полки. Дальше отчёт уходит без человека: его ждёт следующий магазин. */
const PATIENCE_MS = 10_000;

/**
 * Отчёт мерчандайзера: заполнить, снять, отправить.
 *
 * Отправлять можно было только со связью, а фото грузилось прямо из-под камеры:
 * в подвале торгового центра снимок пропадал, отчёт не уходил, и визит весь день
 * стоял несделанным. Теперь и снимок, и отчёт сперва ложатся на телефон, а
 * уходят сами (store/visit-queue); снимки едут, пока заполняют чек-лист.
 *
 * @param resume Телефон закрыл приложение из-под камеры: начатое продолжается без вопроса.
 */
export function useVisitReport({ planId, shopId, shopName, resume }: { planId: number; shopId: number; shopName?: string; resume?: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  // Чей отчёт — решено при открытии: смена входа при открытом экране записала бы
  // чек-лист мерчандайзера А под ключ Б.
  const [userId] = useState(() => useAuthStore.getState().user?.id);
  const [slot] = useState(() => visitDraftSlot(userId, String(planId)));
  const was = useBroughtBack<ReportDraft>();
  const [checked, setChecked] = useState(was !== null);
  const [draft, setDraft] = useState<ReportDraft>(was ?? EMPTY_REPORT);
  /** saved — лежит на телефоне и уходит: терять при уходе с экрана уже нечего. */
  const [state, setState] = useState<"filling" | "sending" | "saved">("filling");

  const filled = isFilled(draft);
  const autoDraft = useAutoDraft(checked ? slot : null, filled ? draft : null, filled,
    () => notify.info(t("Отчёт не отправлен — сохранён черновиком. Откройте визит, чтобы продолжить.", "Hisobot yuborilmadi — qoralama sifatida saqlandi. Davom etish uchun tashrifni oching.")));
  useWorkAtHand(state !== "filling" ? null : filled ? draft : undefined);

  // ── Снимки ────────────────────────────────────────────────────────────────
  const [loading, setLoading] = useState<ReadonlySet<string>>(() => new Set());
  const removed = useRef(new Set<string>());
  /** По одному: пять снимков разом по слабой связи не доезжают все пять. */
  const turn = useRef<Promise<void>>(Promise.resolve());

  const upload = useCallback((photos: ReportPhoto[]) => {
    const files = photos.flatMap(p => (p.uri && !p.url ? [p.uri] : []));
    if (files.length === 0) return;
    setLoading(now => new Set([...now, ...files]));
    const without = (uri: string) => setDraft(d => ({ ...d, photos: d.photos.filter(p => p.uri !== uri) }));
    for (const uri of files) {
      turn.current = turn.current.then(async () => {
        try {
          if (removed.current.has(uri)) return;
          const url = await sendPhoto(uri, "visits");
          if (removed.current.has(uri)) return;
          if (url) { setDraft(d => ({ ...d, photos: d.photos.map(p => (p.uri === uri ? { uri, url } : p)) })); return; }
          without(uri);
          notify.error(t("Снимок не открылся — сделайте ещё раз", "Rasm ochilmadi — qaytadan oling"));
        } catch (e) {
          // Без связи снимок остаётся файлом и уедет вместе с отчётом.
          if (isRetryableError(e)) return;
          without(uri);
          notify.error(errorText(e));
        } finally {
          setLoading(now => new Set([...now].filter(file => file !== uri)));
        }
      });
    }
  }, [t]);

  const add = async (picked: string[]) => {
    const photos = await Promise.all(picked.map(async uri => ({ uri: await keepPhoto(uri, "report") })));
    setDraft(d => ({ ...d, photos: [...d.photos, ...photos] }));
    upload(photos);
  };
  /*
    Одно окно за раз. Второе нажатие, пока камера открывается, телефон
    возвращает «отменой», и запись о том, к какому визиту снимают, стёрлась бы:
    выгрузи Android приложение под камерой — снимок пропал бы.
  */
  const picking = useRef(false);
  const once = async (pick: () => Promise<void>) => {
    if (picking.current) return;
    picking.current = true;
    try { await pick(); } finally { picking.current = false; }
  };
  const shoot = () => once(async () => {
    if (userId != null) await rememberShot({ planId, ownerId: userId, report: true });
    const uri = await takePhoto();
    if (uri) await add([uri]);
    await forgetShot();
  });
  const choose = () => once(async () => add(await choosePhotos({ limit: PHOTOS_MAX - draft.photos.length })));
  const removePhoto = (photo: ReportPhoto) => {
    setDraft(d => ({ ...d, photos: d.photos.filter(p => p !== photo) }));
    if (!photo.uri) return;
    removed.current.add(photo.uri);
    dropPhoto(photo.uri);
  };

  // ── Начатое раньше ────────────────────────────────────────────────────────
  useEffect(() => {
    let left = false;
    const fill = (from: ReportDraft) => { setDraft(from); upload(from.photos); };
    void Promise.all([loadUserDraft<SavedReport>(slot), useVisitQueue.getState().load()]).then(([saved]) => {
      if (left) return;
      // Телефон закрывал приложение: набранное уже на экране, снимкам — ехать дальше.
      if (was) { if (slot) autoDraft.continued(slot); upload(was.photos); return; }
      setChecked(true);
      // Отчёт ещё ждёт отправки: дополнить его, а не заменить пустым.
      const queued = useVisitQueue.getState().actions.find(a => a.planId === planId && a.report && isHere(a, userId))?.report;
      const kept = reportFrom(saved ?? {});
      if (!isFilled(kept)) { if (queued) fill(reportFrom(queued)); return; }

      const proceed = () => { if (slot) autoDraft.continued(slot); fill(kept); };
      if (resume) {
        proceed();
        sayAllIsHere();
        return;
      }
      const marked = Object.keys(kept.present).length;
      const shots = kept.photos.length;
      ask(
        t("Продолжить черновик?", "Qoralamani davom ettirasizmi?"),
        t(`Отчёт по этому визиту начат, но не отправлен: ${shots} фото, отмечено ${marked} ${plural(marked, "товар", "товара", "товаров")}.`,
          `Bu tashrif hisoboti boshlangan, lekin yuborilmagan: ${shots} ta rasm, ${marked} ta mahsulot belgilangan.`),
        [
          { text: t("Начать заново", "Qaytadan boshlash"), style: "cancel", onPress: () => {
            void clearUserDraft(slot);
            const waiting = new Set(queued?.photos.map(p => p.uri));
            kept.photos.forEach(p => { if (!waiting.has(p.uri)) dropPhoto(p.uri); });
            if (queued) fill(reportFrom(queued));
          } },
          { text: t("Продолжить", "Davom etish"), onPress: proceed },
        ],
      );
    });
    return () => { left = true; };
  // Один раз на открытие: у экрана один визит.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Возвращает, пора ли закрывать экран: отчёт ушёл или лёг на телефон. */
  const send = async (rows: { productId: number; productName: string }[]): Promise<boolean> => {
    if (state !== "filling") return false;
    let ownerId: number;
    try { ownerId = ownerOrThrow(); }
    catch (e) { notify.error(errorText(e)); return false; }

    setState("sending");
    const outcome = await useVisitQueue.getState().submit(
      { planId, status: "visited", shopName, ownerId, report: reportOf(shopId, rows, draft) },
      { patience: PATIENCE_MS, onSaved: () => { autoDraft.sent(); setState("saved"); } },
    );
    if (outcome.result === "refused" || outcome.result === "lost") {
      // Отчёт снова на экране: исправить или повторить может только человек.
      autoDraft.back();
      setState("filling");
      haptic("error");
      if (outcome.result === "refused") notify.error(t(`Отчёт не принят: ${outcome.why}`, `Hisobot qabul qilinmadi: ${outcome.why}`));
      else ask(
        t("Отчёт НЕ сохранён", "Hisobot SAQLANMADI"),
        t("На телефоне нет места. Освободите место и отправьте отчёт ещё раз, не закрывая этот экран.", "Telefonda joy yo'q. Joy bo'shatib, bu ekranni yopmasdan hisobotni qayta yuboring."),
      );
      return false;
    }
    haptic("success");
    // Точка на карте начальника — как у агента: без неё отчёт был визитом без места.
    void sendVisitPing();
    if (outcome.result === "waiting") {
      const why = whyWaiting(outcome.failure, outcome.why);
      notify.info(t(`${why} — отчёт сохранён на телефоне и уйдёт сам`, `${why} — hisobot telefonda saqlandi va o'zi yuboriladi`));
      return true;
    }
    markInPlans(qc, planId, "visited");
    if (outcome.value.photoLost) notify.warning(photoLostText(true));
    else notify.success(t("Отчёт отправлен!", "Hisobot yuborildi!"));
    return true;
  };

  return { draft, change: setDraft, loading, shoot, choose, removePhoto, send, busy: state !== "filling" };
}
