import { create } from "zustand";

/** Что мешает слежению. expo_go — фоновой геолокации в чужом приложении на iPhone не бывает; google — в телефоне нет его служб. */
export type TrackTrouble = "permission" | "service" | "expo_go" | "google" | "failed" | "rough";

/** Слежение молчало, а человек тем временем уехал (lib/track-gap). */
export interface TrackGap { ownerId: number; from: number; to: number; km: number }

export interface TrackStatus {
  /** Система снимает точки. */
  on: boolean;
  /** Разрешено «Всегда»: переживёт закрытое приложение и перезагрузку. Без него — пока приложение не закрыли. */
  always: boolean;
  trouble: TrackTrouble | null;
}

/**
 * Слежение, как оно есть на самом деле, — для экранов.
 *
 * wants — включил ли его человек (null — ещё не прочитано), status — что из
 * этого вышло. Раньше экран показывал «активно» по одному желанию: слежение
 * стояло, а переключатель горел.
 */
export const useTrackStore = create<{ wants: boolean | null; status: TrackStatus | null; gap: TrackGap | null }>(() => ({ wants: null, status: null, gap: null }));
