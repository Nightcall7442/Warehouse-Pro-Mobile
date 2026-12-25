import type { CreateShopInput, Shop } from "../api";

/**
 * Сколько знаков держит справочник магазинов.
 *
 * Длиннее сервер записать не может: телефон с двумя номерами и припиской давал
 * «внутреннюю ошибку», а магазин из очереди не уходил никогда.
 */
export const SHOP_LIMITS = { name: 255, ownerName: 255, phone: 20, city: 100, district: 100, address: 500, notes: 10_000 } as const;
export type ShopText = keyof typeof SHOP_LIMITS;

export interface ShopForm extends Record<ShopText, string> { territoryId: number | null }

export const EMPTY_SHOP: ShopForm = { name: "", ownerName: "", phone: "", city: "", district: "", address: "", notes: "", territoryId: null };

/** Недописанная анкета. Ключ — чтобы, продолжив, завести тот же магазин, а не второй. */
export interface ShopDraft {
  form: ShopForm;
  photo: { uri: string; url?: string } | null;
  point: { gpsLat: string; gpsLng: string; accuracy?: number } | null;
  key: string;
}

export const formOf = (shop: Shop | CreateShopInput): ShopForm => ({
  name: shop.name, ownerName: shop.ownerName ?? "", phone: shop.phone ?? "", city: shop.city ?? "", district: shop.district ?? "",
  address: shop.address ?? "", notes: shop.notes ?? "", territoryId: shop.territoryId ?? null,
});

/** Только то, что человек изменил: поправленное офисом, пока форма открыта, не затирается прежним. */
export function changedIn(before: ShopForm, after: ShopForm): Partial<ShopForm> {
  const changed: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof ShopForm)[]) {
    const now = typeof after[key] === "string" ? after[key].trim() : after[key];
    if (now !== before[key]) changed[key] = now;
  }
  return changed as Partial<ShopForm>;
}
