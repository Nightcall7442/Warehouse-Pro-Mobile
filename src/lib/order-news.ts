import type { CreatedOrder } from "../api";
import { tt } from "../i18n";
import { formatMoney } from "../store/branding";
import { heldNotice } from "./hold-reason";

/**
 * Что сказать агенту о принятом заказе; null — всё вышло, как он обещал магазину.
 *
 * Сервер считает итог по своим ценам на момент отправки. Поменялись они, пока
 * заказ набирали или пока он ждал связи, — в накладной будет не та сумма, что
 * записана у хозяина магазина, и предупредить его надо сегодня, а не у двери.
 */
export function orderNews(order: { shopName: string; quotedTotal?: number }, answer: CreatedOrder | null | undefined): { tone: "warning" | "info"; text: string } | null {
  const { quotedTotal: quoted } = order;
  const actual = answer?.total;
  // Расхождение в копейках — это округление, а не цена.
  const changed = quoted != null && actual != null && Math.abs(actual - quoted) >= 1
    ? tt(`называли ${formatMoney(quoted)}, выходит ${formatMoney(actual)} — цены поменялись, предупредите магазин`,
      `aytilgani ${formatMoney(quoted)}, aslida ${formatMoney(actual)} — narxlar o'zgargan, do'konni ogohlantiring`)
    : null;
  if (!changed && !answer?.held) return null;
  const said = [answer?.held ? heldNotice(answer.holdReason, tt) : null, changed].filter(Boolean).join("; ");
  return { tone: changed ? "warning" : "info", text: order.shopName ? `${order.shopName}: ${said}` : said };
}
