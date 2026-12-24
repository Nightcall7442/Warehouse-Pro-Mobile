import { useDebtQueue } from "../store/debt-queue";
import { useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";
import { useVanQueue } from "../store/van-queue";
import { useVisitQueue } from "../store/visit-queue";
import { currentUserId } from "./queue-owner";
import { flushPendingLocations } from "./track-points";

let running: Promise<void> | null = null;
let again: { now?: boolean } | null = null;

/**
 * Отправить всё своё, что накопилось.
 *
 * Поводов несколько — вход, связь, возврат в приложение, время, нажатие, — а
 * проход один. Повод, пришедший посреди прохода, не теряется: проход, висевший
 * на мёртвой связи, повторится, раз она вернулась.
 */
export function sendAll(options: { now?: boolean } = {}): Promise<void> {
  if (running) { again = { now: options.now || again?.now }; return running; }
  // Кто вошёл, ещё не известно: записи ушли бы под первым попавшимся ключом.
  if (currentUserId() == null) return Promise.resolve();
  running = (async () => {
    for (let round: { now?: boolean } | null = options; round; round = again) {
      again = null;
      await Promise.all([
        useVisitQueue.getState().sync(round),
        // Заказы — за магазинами: настоящий id магазина появляется, когда он уйдёт.
        useShopQueue.getState().sync(round).then(() => useOfflineStore.getState().syncAll(round ?? {})),
        useOfflineStore.getState().syncDeliveryActions(round),
        useVanQueue.getState().sync(round),
        useDebtQueue.getState().sync(round),
        // Точки, снятые без связи: у агента без слежения их больше некому отправить.
        flushPendingLocations(),
      ]).catch(e => { if (__DEV__) console.warn("[send-all]", e); });
    }
  })().finally(() => { running = null; });
  return running;
}
