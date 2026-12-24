/**
 * Чья запись в очереди.
 *
 * Телефон в поле бывает общим: агент сдаёт смену и отдаёт его сменщику, а сервер
 * берёт автора из входа, а не из запроса. Без хозяина на записи заказ агента А
 * уходил под агентом Б — вместе с выручкой и процентом.
 */
import { cachedProfileId, useAuthStore } from "../store/auth";

export function currentUserId(): number | undefined {
  return useAuthStore.getState().user?.id;
}

/** Хозяин известен, и это вошедший. Запись без хозяина — ничья для всех. */
export function isOwnedBy(entry: { ownerId?: number }, userId: number | null | undefined): boolean {
  return entry.ownerId != null && entry.ownerId === userId;
}

/** Уходит ли запись сама: своя, ещё не ушла и сервер не отказал ей по существу. */
export function shouldAutoSync(entry: { synced: boolean; retryable?: boolean; ownerId?: number }, userId?: number): boolean {
  return !entry.synced && entry.retryable !== false && isOwnedBy(entry, userId);
}

/** Хозяин «никто»: настоящий номер человека положительный и с ним не совпадёт. */
export const NO_OWNER = -1;

/**
 * Записи прежних сборок без хозяина — привязать при чтении с диска.
 *
 * Хозяин у них почти наверняка тот, чей профиль лежит на телефоне. Профиля нет —
 * запись помечается ничьей на диске: иначе следующее чтение отдало бы её тому,
 * кто войдёт потом. Профиль не прочитался (связка ключей iPhone заперта) — не
 * решаем ничего до следующего чтения.
 *
 * Возвращает новый список, если кого-то привязали, иначе null.
 */
export async function adoptOwnerless<T extends { ownerId?: number }>(list: T[]): Promise<T[] | null> {
  if (!list.some(e => e.ownerId == null)) return null;
  const profile = await cachedProfileId();
  return profile === undefined ? null : giveOwnerless(list, profile ?? NO_OWNER);
}

/** Записям без хозяина — этого хозяина. null — таких записей нет. */
export function giveOwnerless<T extends { ownerId?: number }>(list: T[], ownerId: number): T[] | null {
  return list.some(e => e.ownerId == null) ? list.map(e => (e.ownerId == null ? { ...e, ownerId } : e)) : null;
}

/** Своя и ещё на телефоне. Ту, что прямо сейчас уходит с открытого экрана, «не отправленной» не называем. */
export function isHere(entry: { synced: boolean; ownerId?: number; status?: string; status_?: string }, userId: number | null | undefined): boolean {
  // У визита status занят состоянием самого визита, отправка — в status_.
  return !entry.synced && isOwnedBy(entry, userId) && (entry.status_ ?? entry.status) !== "sending";
}
