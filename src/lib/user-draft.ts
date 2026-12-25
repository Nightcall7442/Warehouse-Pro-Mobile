import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Черновики заказа, отчёта о визите и анкеты магазина — у каждого человека свои.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * Ключ был один на телефон («order_draft», «visit_draft_<план>»), и чтобы
 * сменщик на общем телефоне не получил чужой черновик, его стирали при любом
 * конце сессии — в том числе по ответу 401, когда токен просто истёк. Тот же
 * мерчандайзер, вошедший обратно через минуту, терял чек-лист на двести
 * позиций, набранный в магазине: другой копии нет.
 *
 * Теперь в ключе номер человека. Чужой черновик не показывается, потому что
 * его не находят по ключу, а не потому, что его стёрли, — и свой переживает
 * повторный вход.
 *
 * ── Старые ключи ────────────────────────────────────────────────────────────
 *
 * Черновик под старым ключом подхватывается как свой. Это безопасно: прежняя
 * версия стирала такие ключи при каждом входе и выходе, и sweepDrafts делает
 * то же при каждом конце сессии. Значит, если он лежит, его набрал тот, чья
 * сессия идёт сейчас.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const LEGACY_ORDER = "order_draft";
/** Старый ключ визита — «visit_draft_<план>», без номера человека. */
const LEGACY_VISIT = /^visit_draft_[^_]+$/;

export interface DraftSlot { key: string; /** Ключ прежних сборок. */ legacy?: string }

/**
 * Без человека черновика нет: писать его некуда и показывать некому.
 *
 * У каждого магазина черновик заказа свой: начатый у одного прилавка и
 * отложенный раньше молча затирался первым же товаром, набранным у другого.
 * У заказа из очереди, который исправляют, — под его ключом: в тот же магазин
 * может быть начат ещё один.
 */
export const orderDraftSlot = (userId?: number | null, about?: number | string | null): DraftSlot | null =>
  userId == null ? null : { key: about == null ? `order_draft:${userId}` : `order_draft:${userId}:${about}`, legacy: LEGACY_ORDER };

export const visitDraftSlot = (userId: number | null | undefined, planId: string): DraftSlot | null =>
  userId == null ? null : { key: `visit_draft_${userId}_${planId}`, legacy: `visit_draft_${planId}` };

/** Анкета нового магазина — одна: вторую начинают, когда закончили или бросили первую. */
export const shopDraftSlot = (userId?: number | null): DraftSlot | null => (userId == null ? null : { key: `shop_draft:${userId}` });

/**
 * Заказ из очереди ушёл или удалён — начатые к нему правки больше ни к чему.
 *
 * Ключ у правок и у заказа один: досланные после него, они вернули бы с сервера
 * уже принятый заказ, и агент считал бы, что ушёл исправленный.
 */
export function forgetFix(userId: number | undefined, orderKey: string | undefined): void {
  if (userId != null && orderKey) AsyncStorage.removeItem(`order_draft:${userId}:${orderKey}`).catch(() => {});
}

/** Возвращает, лёг ли черновик на диск. Он подстраховка: не лёг — не повод ронять экран. */
export async function saveUserDraft<T extends object>(slot: DraftSlot | null, draft: T): Promise<boolean> {
  if (!slot) return false;
  try {
    await AsyncStorage.setItem(slot.key, JSON.stringify({ ...draft, savedAt: Date.now() }));
    return true;
  } catch { return false; }
}

export async function loadUserDraft<T>(slot: DraftSlot | null): Promise<(T & { savedAt: number }) | null> {
  if (!slot) return null;
  try {
    const raw = (await AsyncStorage.getItem(slot.key)) ?? (slot.legacy ? await AsyncStorage.getItem(slot.legacy) : null);
    if (!raw) return null;
    const draft = JSON.parse(raw) as T & { savedAt: number };
    // Суточный черновик скорее запутает, чем поможет.
    if (!(Date.now() - draft.savedAt <= DAY_MS)) {
      await clearUserDraft(slot);
      return null;
    }
    return draft;
  } catch { return null; }
}

/** Все черновики заказов этого человека, свежие первыми. */
export async function ownOrderDrafts<T>(userId?: number | null): Promise<{ slot: DraftSlot; draft: T & { savedAt: number } }[]> {
  if (userId == null) return [];
  try {
    const own = `order_draft:${userId}`;
    const keys = (await AsyncStorage.getAllKeys()).filter(k => k === LEGACY_ORDER || k === own || k.startsWith(`${own}:`));
    if (keys.length === 0) return [];
    return (await AsyncStorage.multiGet(keys))
      .filter(([, raw]) => isFresh(raw))
      .map(([key, raw]) => ({ slot: { key, legacy: LEGACY_ORDER }, draft: JSON.parse(raw ?? "") as T & { savedAt: number } }))
      .sort((a, b) => b.draft.savedAt - a.draft.savedAt);
  } catch { return []; }
}

export async function clearUserDraft(slot: DraftSlot | null): Promise<void> {
  if (!slot) return;
  try { await AsyncStorage.multiRemove(slot.legacy ? [slot.key, slot.legacy] : [slot.key]); } catch { /* см. выше */ }
}

/**
 * Конец сессии: убрать то, что уже никому не покажется.
 *
 * Старые ключи без человека уходят всегда — чьи они, после конца сессии уже
 * не сказать. Свои черновики и корзина каждого остаются, кроме просроченных:
 * иначе брошенные отчёты по планам копились бы на телефоне вечно.
 */
export async function sweepDrafts(): Promise<void> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(LEGACY_ORDER) || k.startsWith("visit_draft_") || k.startsWith("shop_draft:") || k.startsWith("cart:"));
    if (keys.length === 0) return;
    const dead = (await AsyncStorage.multiGet(keys))
      .filter(([k, raw]) => k === LEGACY_ORDER || LEGACY_VISIT.test(k) || !isFresh(raw))
      .map(([k]) => k);
    if (dead.length > 0) await AsyncStorage.multiRemove(dead);
  } catch { /* хранилище недоступно — выход всё равно должен состояться */ }
}

function isFresh(raw: string | null): boolean {
  try { return Date.now() - (JSON.parse(raw ?? "") as { savedAt: number }).savedAt <= DAY_MS; }
  catch { return false; }
}
