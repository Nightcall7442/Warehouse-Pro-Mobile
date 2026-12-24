/** Магазины для назначения визитов: по территориям, с поиском и отметкой «уже в плане». */
import type { Plan, ShopSummary } from "../api";

export interface ShopArea {
  key: string;
  /** null — магазины без территории. */
  name: string | null;
  shops: ShopSummary[];
}

export type AssignRow =
  | { type: "area"; key: string; area: ShopArea; open: boolean; first: boolean; last: boolean }
  | { type: "shop"; key: string; shop: ShopSummary; last: boolean };

const NONE = "-";
const byName = (a: string, b: string) => a.localeCompare(b, "ru");

/**
 * Территории, если фирма их завела; иначе район или город из карточки.
 *
 * Раньше делили всегда по району или городу, а район сервер не присылал: вся
 * сеть лежала одной кучей «Ташкент», и назначить можно было только её целиком.
 */
export function shopAreas(shops: readonly ShopSummary[]): ShopArea[] {
  const zoned = shops.some(s => s.territoryName);
  const areas = new Map<string, ShopArea>();
  for (const shop of shops) {
    const name = (zoned ? shop.territoryName : shop.district || shop.city)?.trim() || null;
    const key = name ?? NONE;
    const area = areas.get(key);
    if (area) area.shops.push(shop); else areas.set(key, { key, name, shops: [shop] });
  }
  for (const area of areas.values()) area.shops.sort((a, b) => byName(a.name, b.name));
  return [...areas.values()].sort((a, b) => (a.name === null ? 1 : 0) - (b.name === null ? 1 : 0) || byName(a.name ?? "", b.name ?? ""));
}

/** Нашлась территория — показываем её целиком, нашёлся магазин — только его. */
export function findShops(areas: readonly ShopArea[], search: string): ShopArea[] {
  const words = search.trim().toLowerCase();
  if (!words) return [...areas];
  const has = (v: string | null | undefined) => (v ?? "").toLowerCase().includes(words);
  return areas.flatMap(a => {
    if (has(a.name)) return [a];
    const shops = a.shops.filter(s => has(s.name) || has(s.address));
    return shops.length ? [{ ...a, shops }] : [];
  });
}

export function assignRows(areas: readonly ShopArea[], open: ReadonlySet<string> | "all"): AssignRow[] {
  return areas.flatMap((area, i): AssignRow[] => {
    const shown = open === "all" || open.has(area.key);
    const end = i === areas.length - 1;
    return [
      { type: "area", key: `a-${area.key}`, area, open: shown, first: i === 0, last: end && !shown },
      ...(shown ? area.shops.map((shop, n): AssignRow => ({ type: "shop", key: `s-${shop.id}`, shop, last: end && n === area.shops.length - 1 })) : []),
    ];
  });
}

/** К кому из сотрудников магазин уже стоит в плане на этот день. */
export function plannedShops(plans: readonly Plan[] | undefined): Map<number, { agentId: number; name: string }[]> {
  const out = new Map<number, { agentId: number; name: string }[]>();
  for (const p of plans ?? []) {
    if (!p.shopId || p.agentId === undefined) continue;
    const list = out.get(p.shopId) ?? [];
    if (!list.some(x => x.agentId === p.agentId)) list.push({ agentId: p.agentId, name: p.agentName ?? "" });
    out.set(p.shopId, list);
  }
  return out;
}
