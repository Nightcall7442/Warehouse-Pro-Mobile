import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { setTracking } from "../backgroundLocation";
import { pointNow, type NoPoint } from "../lib/point-now";
import { lastPointAt, sendPoints, waitingPoints, type PendingPoint } from "../lib/track-points";
import { useAuthStore } from "../store/auth";
import { useTrackStore } from "../store/tracking";

/** Чем кончилось «Поделиться геолокацией». */
export type Shared =
  | { state: "idle" | "looking" }
  | { state: "none"; why: NoPoint }
  /** kept — точка в телефоне и уйдёт сама; problem — что помешало ей уйти сейчас. */
  | { state: "sent" | "kept" | "refused"; point: PendingPoint; problem?: unknown };

/** Всё, что экран «GPS» знает и умеет. */
export function useGps() {
  const userId = useAuthStore(s => s.user?.id);
  const wants = useTrackStore(s => s.wants);
  const status = useTrackStore(s => s.status);
  const [shared, setShared] = useState<Shared>({ state: "idle" });
  const [kept, setKept] = useState<{ waiting: number; lastAt: number | null }>({ waiting: 0, lastAt: null });
  const alive = useRef(true);
  const busy = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const look = useCallback(async () => {
    const [waiting, lastAt] = await Promise.all([waitingPoints(), lastPointAt()]);
    if (alive.current) setKept({ waiting, lastAt });
  }, []);
  // Точки снимает и отправляет система, экрану об этом никто не скажет.
  useFocusEffect(useCallback(() => {
    void look();
    const timer = setInterval(() => { void look(); }, 15_000);
    return () => clearInterval(timer);
  }, [look]));

  const share = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setShared({ state: "looking" });
    let done: Shared = { state: "none", why: "lost" };
    try {
      const point = await pointNow({ ask: true, waitMs: 15_000 });
      done = typeof point === "string" ? { state: "none", why: point } : { ...(await sendPoints(point)), point };
    } catch { /* сказали «не нашлось» — чинить человеку больше нечего */ }
    busy.current = false;
    if (alive.current) setShared(done);
    await look();
  }, [look]);

  const turn = useCallback(async (on: boolean) => {
    if (userId == null) return;
    await setTracking(userId, on);
    // Первую точку — сразу: включил и видит, что работает.
    if (on && useTrackStore.getState().status?.on) await share();
  }, [userId, share]);

  return { wants, status, shared, waiting: kept.waiting, lastAt: kept.lastAt, share, turn };
}
