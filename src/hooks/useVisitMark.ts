import { useCallback, useRef, useState } from "react";
import { Alert, Linking, Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useQueryClient } from "@tanstack/react-query";
import { saveVisitPhoto, updatePlanStatus, uploadFile, type NoOrderChoice, type Plan } from "../api";
import { tt } from "../i18n";
import { errorText } from "../lib/error-text";
import { haptic } from "../lib/haptics";
import { forgetShot, rememberShot } from "../lib/lost-shot";
import { ownerOrThrow } from "../lib/offline-guard";
import { preparePhoto } from "../lib/prepare-photo";
import { sendVisitPing } from "../lib/visit-ping";
import { isRetryableError } from "../store/offline";
import { notify } from "../store/toast";
import { useVisitQueue } from "../store/visit-queue";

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

/** Снимок с камеры; null — передумал, не разрешил или камера не открылась. */
async function shoot(): Promise<string | null> {
  try {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(tt("Нет доступа", "Ruxsat yo'q"), tt("Разрешите доступ к камере в настройках", "Sozlamalarda kameraga ruxsat bering"), [
        { text: tt("Отмена", "Bekor"), style: "cancel" },
        { text: tt("Настройки", "Sozlamalar"), onPress: () => { Linking.openSettings?.().catch(() => {}); } },
      ]);
      return null;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7 });
    return result.canceled ? null : result.assets?.[0]?.uri ?? null;
  } catch {
    notify.error(tt("Камера не открылась. Попробуйте ещё раз.", "Kamera ochilmadi. Qayta urinib ko'ring."));
    return null;
  }
}

/**
 * Отметка визита — одна на все экраны.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * Два экрана отмечали визит каждый по-своему. Один умел фото, другой нет; один
 * отправлял точку на карту и для отметок без связи, другой — забывал: визит из
 * очереди приходил без точки, и проверка на подлог считала его подозрительным.
 *
 * ── Правила ─────────────────────────────────────────────────────────────────
 *
 *  • Нет связи — отметка в очередь (store/visit-queue) и уйдёт сама; отказ
 *    сервера по существу — вслух, со словами сервера.
 *  • Кто вошёл — до запроса: ответ 401 обнуляет вошедшего раньше, чем отметка
 *    дойдёт до очереди (lib/offline-guard).
 *  • Второе касание, пока идёт первое, не считается: на медленной связи визит
 *    уходил дважды.
 *  • Список меняется сразу, не дожидаясь ответа на перезапрос.
 *  • «Посещён» сам ставит точку на карту начальника. Точка не задерживает
 *    отметку и не отменяет её (lib/visit-ping).
 */
export function useVisitMark(): VisitMark {
  const qc = useQueryClient();
  const enqueue = useVisitQueue(s => s.add);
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

  const saved = useCallback((plan: Plan, status: Plan["status"], choice?: NoOrderChoice) => {
    const visitedAt = status === "visited" ? new Date().toISOString() : undefined;
    qc.setQueriesData<Plan[]>({ queryKey: ["plans"] }, old =>
      Array.isArray(old) ? old.map(p => (p.id === plan.id ? { ...p, status, visitedAt, ...choice } : p)) : old);
    for (const key of ["plans", "myQuota", "agentKpi"]) void qc.invalidateQueries({ queryKey: [key] });
    if (status === "visited") void sendVisitPing();
  }, [qc]);

  const mark = useCallback((plan: Plan, status: Plan["status"], choice?: NoOrderChoice) => once(plan.id, async () => {
    let ownerId: number | undefined;
    try {
      ownerId = ownerOrThrow();
      await updatePlanStatus(plan.id, status, undefined, choice);
      saved(plan, status, choice);
    } catch (e) {
      const why = errorText(e);
      if (!isRetryableError(e)) { haptic("error"); notify.error(REJECTED(why)); return; }
      if (!(await enqueue({ planId: plan.id, status, noOrder: choice, ownerId }))) {
        haptic("error");
        notify.error(tt(`Отметка не сохранена: ${why} Повторите, когда появится связь.`, `Belgi saqlanmadi: ${why} Aloqa paydo bo'lganda qayta urining.`));
        return;
      }
      notify.info(tt("Нет связи — отметка сохранена и уйдёт сама", "Aloqa yo'q — belgi saqlandi, o'zi yuboriladi"));
      // Точка снимается сейчас, где агент стоит, и ждёт связи вместе с отметкой.
      if (status === "visited") void sendVisitPing();
    }
  }), [enqueue, once, saved]);

  const markWithPhoto = useCallback((plan: Plan, choice?: NoOrderChoice) => once(plan.id, async () => {
    let ownerId: number;
    try { ownerId = ownerOrThrow(); }
    catch (e) { notify.error(errorText(e)); return; }

    if (Platform.OS === "ios" && choice) await new Promise(resolve => setTimeout(resolve, SHEET_AWAY_MS));
    await rememberShot({ planId: plan.id, ownerId, choice });
    const uri = await shoot();
    await forgetShot();
    if (!uri) return;

    let photoUrl: string | undefined;
    try {
      // Снимок уменьшается перед отправкой: камера отдаёт полное разрешение.
      const { dataUrl } = await preparePhoto(uri);
      // Папка visits, а не shops: это доказательство обхода, а не лицо магазина.
      photoUrl = await uploadFile(dataUrl, "visits");
      await saveVisitPhoto(plan.id, photoUrl, undefined, undefined, choice);
      saved(plan, "visited", choice);
      notify.success(tt("Фото отправлено, визит отмечен", "Rasm yuborildi, tashrif belgilandi"));
    } catch (e) {
      // Снимок уже в хранилище — в очередь идёт ссылка на него, иначе файл камеры.
      const shot = photoUrl ? { photoUrl } : { photoUri: uri };
      if (isRetryableError(e) && await enqueue({ planId: plan.id, status: "visited", ...shot, noOrder: choice, ownerId })) {
        notify.info(tt("Нет связи — фото и отметка сохранены и уйдут сами", "Aloqa yo'q — rasm va belgi saqlandi, o'zi yuboriladi"));
        void sendVisitPing();
        return;
      }
      haptic("error");
      const why = errorText(e);
      notify.error(photoUrl ? REJECTED(why) : tt(`Фото не отправлено: ${why}`, `Rasm yuborilmadi: ${why}`));
    }
  }), [enqueue, once, saved]);

  return { mark, markWithPhoto, busy };
}
