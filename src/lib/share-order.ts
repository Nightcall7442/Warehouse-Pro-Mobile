import { getTrackingLink } from "../api";

/*
  Ссылка «где мой заказ» — в сообщение «Поделиться» карточки заказа.

  Магазин звонит агенту «когда привезут?», агент звонит курьеру, курьер за
  рулём. Ссылка отвечает сама (страница /t/<метка> веба). Ручка
  order.trackingLink была, а телефон её не звал: поделиться можно было
  только номером, суммой и статусом.

  Ссылки нет (заказ ждёт подтверждения, закрыт, нет связи) — делимся как
  раньше, без неё: «Поделиться» не должно ломаться из-за дополнения.
*/

/** Дольше не ждём: человек нажал «Поделиться» и смотрит на экран. */
const LINK_WAIT_MS = 4_000;

export async function trackingLinkOrNull(
  orderId: number,
  fetchLink: (id: number) => Promise<{ url: string }> = getTrackingLink,
  waitMs: number = LINK_WAIT_MS,
): Promise<string | null> {
  try {
    const r = await Promise.race([
      fetchLink(orderId),
      new Promise<null>(resolve => setTimeout(() => resolve(null), waitMs)),
    ]);
    return r?.url ?? null;
  } catch {
    return null;
  }
}

/**
 * Текст к ссылке для магазина — на двух языках сразу: язык магазина телефон
 * не знает. Тот же, что у веба (src/components/delivery/links.ts).
 */
export function trackingShareText(orderNumber: string): string {
  return `Заказ ${orderNumber}: где он сейчас / Buyurtma ${orderNumber}: hozir qayerda`; // i18n-ignore: пара ru/uz в одной строке
}
