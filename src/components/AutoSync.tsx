import { useEffect } from "react";
import { AppState, type AppStateStatus } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { useQueryClient } from "@tanstack/react-query";
import { keepTracking } from "../backgroundLocation";
import { sweepPhotos } from "../lib/keep-photo";
import { recoverShot } from "../lib/lost-shot";
import { openPlace } from "../lib/open-place";
import { sendAll } from "../lib/send-all";
import { onSent } from "../lib/send-lane";
import { SENT_FIGURES } from "../lib/stale-keys";
import { useUnsent } from "../lib/unsent";
import { useAuthStore } from "../store/auth";
import { restoreCart } from "../store/cart";
import { useDebtQueue } from "../store/debt-queue";
import { useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";
import { useVanQueue } from "../store/van-queue";
import { queuedPhotos, useVisitQueue } from "../store/visit-queue";

/** Через сколько секунд пробовать снова, пока что-то ждёт. */
const PAUSES = [30, 60, 120, 300];

/**
 * Накопленное уходит само: после входа, когда вернулась связь или приложение и —
 * пока приложение открыто — по времени.
 *
 * Без времени минутный сбой сервера держал заказ до тех пор, пока агент не
 * свернёт приложение: связь-то не пропадала, и повода отправить не было.
 */
export function AutoSync() {
  const qc = useQueryClient();
  // Очередь читается с диска раньше, чем известно, кто вошёл: нужны оба.
  const loaded = useOfflineStore(s => s.loaded);
  const authed = useAuthStore(s => s.isAuthenticated);
  const userId = useAuthStore(s => s.user?.id);
  const waiting = useUnsent().total > 0;

  useEffect(() => { if (loaded && authed) void sendAll(); }, [loaded, authed]);

  useEffect(() => {
    void useVanQueue.getState().load();
    void useDebtQueue.getState().load();
    void Promise.all([useVisitQueue.getState().load(), useShopQueue.getState().load()])
      .then(() => sweepPhotos([...queuedPhotos(), ...useShopQueue.getState().shops.map(s => s.photoUri)]));
  }, []);

  // Что ушло — то на экранах и перечитывается, откуда бы оно ни отправилось.
  useEffect(() => onSent(lane => {
    for (const queryKey of SENT_FIGURES[lane]) void qc.invalidateQueries({ queryKey });
  }), [qc]);

  useEffect(() => {
    let wasOffline = false;
    const unsubscribe = NetInfo.addEventListener(({ isConnected }) => {
      const online = isConnected ?? true;
      if (online && wasOffline) void sendAll();
      wasOffline = !online;
    });
    const app = AppState.addEventListener("change", (s: AppStateStatus) => { if (s === "active") void sendAll(); });
    return () => { unsubscribe(); app.remove(); };
  }, []);

  useEffect(() => {
    if (!waiting || !authed) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const next = (step: number) => {
      if (stopped) return;
      timer = setTimeout(() => { void sendAll().finally(() => next(step + 1)); }, PAUSES[Math.min(step, PAUSES.length - 1)] * 1000);
    };
    next(0);
    return () => { stopped = true; clearTimeout(timer); };
  }, [waiting, authed]);

  // Слежение включал сам человек: после входа, перезагрузки телефона и обновления
  // программы оно продолжается, а не ждёт захода на вкладку «GPS».
  useEffect(() => {
    if (!authed || userId == null) return;
    void restoreCart(userId);
    void keepTracking(userId);
    // Снимок, сделанный, пока Android выгружал приложение из-под камеры. Анкету
    // нового магазина открываем снова: человек вернулся из камеры — и он в ней.
    void recoverShot(userId).then(found => {
      if (found === "shop") openPlace("/shop/new?resume=1");
      else if (found) void sendAll();
    });
    const app = AppState.addEventListener("change", (s: AppStateStatus) => { if (s === "active") void keepTracking(userId); });
    return () => app.remove();
  }, [authed, userId]);

  return null;
}
