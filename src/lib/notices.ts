/** Уведомления: куда ведёт каждое и по каким дням они разложены. */
import type { AppNotification } from "../api";
import { localDay, moment } from "./dates";
import { whole } from "./text";
import { canSeeAgentMap, isOffice, isTabVisible, walksVisits } from "./tabs";

/** Планы визитов: своих — у того, кто ходит, чужих — у того, кто назначает. */
export function plansPlace(role: string | undefined): string | null {
  return walksVisits(role) ? "/(tabs)/plan" : canSeeAgentMap(role) ? "/team/plans" : null;
}

/**
 * Экран приложения по ссылке сервера; null — идти некуда.
 *
 * Сервер пишет адреса сайта, а экраны у приложения свои, и у каждой роли — свой
 * набор. Узнавались две ссылки из восьми: «Новая доставка», «Вам перенесли
 * визит», «Заканчивается товар», «Возврат» по нажатию не вели никуда, а любое
 * «Оплата получена» открывало человеку его же зарплату.
 */
export function placeOf(link: string | null | undefined, role: string | undefined): string | null {
  const path = (link ?? "").split(/[?#]/)[0].replace(/\/+$/, "");
  const order = path.match(/^\/orders?\/(\d+)$/);
  if (order) return `/order/${order[1]}`;
  const orders = isTabVisible("orders", role) ? "/(tabs)/orders" : null;
  switch (path) {
    case "/orders": return orders;
    case "/deliveries": return role === "courier" ? "/(tabs)/deliveries" : orders;
    case "/returns": return isOffice(role) ? "/returns" : null;
    case "/warehouse": return isOffice(role) ? "/goods" : isTabVisible("catalog", role) ? "/(tabs)/catalog" : null;
    case "/agent/plans": return plansPlace(role);
    // Владелец сам себе зарплату не начисляет: страницы у него нет.
    case "/agent-kpi": return role && role !== "ceo" ? "/salary" : null;
    default: return null;
  }
}

/** Что показать человеку: на узбекском — если сервер прислал и его. */
export function noticeText(n: AppNotification, lang: string): { title: string; message: string | null } {
  const [title, message] = lang === "uz" ? [n.titleUz || n.title, n.messageUz || n.message] : [n.title, n.message];
  return { title: whole(title), message: message ? whole(message) : null };
}

export type NoticeRow =
  | { type: "day"; key: string; at: Date | null }
  | { type: "notice"; key: string; notice: AppNotification; first: boolean; last: boolean };

/** Плоский список для FlatList: день, его уведомления, следующий день. Порядок — сервера: свежие сверху. */
export function noticeRows(items: readonly AppNotification[]): NoticeRow[] {
  const rows: NoticeRow[] = [];
  const day = (n: AppNotification | undefined) => (n ? localDay(n.createdAt) : undefined);
  items.forEach((notice, i) => {
    const first = day(notice) !== day(items[i - 1]);
    if (first) rows.push({ type: "day", key: `d-${notice.id}`, at: moment(notice.createdAt) });
    rows.push({ type: "notice", key: `n-${notice.id}`, notice, first, last: day(notice) !== day(items[i + 1]) });
  });
  return rows;
}
