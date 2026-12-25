import { useCallback, useRef, useState } from "react";
import type { CreateOrderInput } from "../api";
import { useT } from "../i18n";
import { ask } from "../lib/ask";
import type { CartLine } from "../lib/cart";
import { errorText } from "../lib/error-text";
import { haptic } from "../lib/haptics";
import { ownerOrThrow } from "../lib/offline-guard";
import { orderNews } from "../lib/order-news";
import { whyWaiting } from "../lib/send-error";
import { uuidv4 } from "../lib/uuid";
import { isLocalShopId, useOfflineStore } from "../store/offline";
import { notify } from "../store/toast";

/** Сколько агент ждёт ответа у прилавка. Дальше заказ уходит без него: его ждёт следующий магазин. */
const PATIENCE_MS = 10_000;

export interface ReadyOrder {
  input: CreateOrderInput;
  shopName: string;
  /** Сумма, которую агент назвал магазину. */
  quotedTotal: number;
  /** Строки с названиями: не уйдёт сразу — на телефоне видно, что в заказе, и его можно исправить. */
  lines: CartLine[];
  /** За кем числится продажа, если не за тем, кто оформляет. */
  sellerName?: string;
  /** Когда заказ взяли — если его исправляют: вчерашний остаётся вчерашним. */
  takenAt?: string;
}

/**
 * Отправка заказа с экрана: сначала на телефон, потом на сервер (store/offline).
 *
 * Ответ потерялся, приложение закрылось, сервер перезапускается — заказ уйдёт
 * сам, с тем же ключом, и вторым в офисе не станет.
 */
export function useSendOrder() {
  const t = useT();
  const running = useRef(false);
  const [sending, setSending] = useState(false);

  /**
   * Ушёл ли заказ с экрана — на сервер или в очередь; null — уже отправляется.
   * why — почему сервер не принял. onSaved — заказ лёг на диск.
   */
  const send = useCallback(async ({ takenAt, ...order }: ReadyOrder, onSaved: () => void): Promise<{ gone: boolean; why?: string } | null> => {
    if (running.current) return null;
    // Автор — до запроса: ответ 401 обнуляет вошедшего раньше, чем заказ ляжет
    // в очередь. Вошедшего нет уже сейчас — не «нет места», а честно.
    let ownerId: number;
    try { ownerId = ownerOrThrow(); }
    catch (e) { haptic("error"); notify.error(errorText(e)); return { gone: false }; }

    running.current = true;
    setSending(true);
    try {
      const outcome = await useOfflineStore.getState().submitOrder(
        { ...order, id: uuidv4(), createdAt: takenAt ?? new Date().toISOString(), synced: false, ownerId },
        { patience: PATIENCE_MS, onSaved },
      );
      if (outcome.result === "sent") {
        // Заказ принят, но ждёт офиса или вышел на другую сумму — сказать сразу,
        // иначе агент ждёт курьера по заказу, который никто не подтвердил.
        const news = orderNews(order, outcome.value);
        haptic("success");
        if (news) notify[news.tone](news.text);
        else notify.success(t("Заказ создан!", "Buyurtma yaratildi!"));
        return { gone: true };
      }
      if (outcome.result === "waiting") {
        // Про цену сказано прямо: сервер посчитает итог по своим ценам на момент
        // отправки. Выйдет другая сумма — придёт сообщение с обеими.
        const later = t("Итог будет пересчитан по ценам на момент отправки.", "Jami yuborish paytidagi narxlar bo'yicha qayta hisoblanadi.");
        const why = whyWaiting(outcome.failure, outcome.why);
        notify.info(isLocalShopId(order.input.shopId)
          ? t(`Заказ сохранён и уйдёт сразу за новым магазином. ${later}`, `Buyurtma saqlandi va yangi do'kondan keyin darhol yuboriladi. ${later}`)
          : t(`${why} — заказ сохранён и уйдёт сам. ${later}`, `${why} — buyurtma saqlandi va o'zi yuboriladi. ${later}`));
        return { gone: true };
      }
      haptic("error");
      if (outcome.result === "refused") { notify.error(outcome.why); return { gone: false, why: outcome.why }; }
      // На рабочих телефонах кончается место: заказ остался бы только в памяти и
      // не пережил бы выгрузки приложения. Окно, а не сообщение: сообщение
      // затрёт следующее, а окно закроют рукой — значит прочтут.
      ask(
        t("Заказ НЕ сохранён", "Buyurtma SAQLANMADI"),
        t("На телефоне нет места, заказ не записался. Он остался на экране как черновик — освободите место и попробуйте снова или продиктуйте заказ в офис. Не закрывайте экран.", "Telefonda joy yo'q, buyurtma yozilmadi. U ekranda qoralama sifatida qoldi — joy bo'shatib, qayta urinib ko'ring yoki buyurtmani ofisga aytib bering. Ekranni yopmang."),
      );
      return { gone: false };
    } finally {
      running.current = false;
      setSending(false);
    }
  }, [t]);

  return { sending, send };
}
