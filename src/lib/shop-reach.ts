import type { OrderDetail } from "../api";
import { mapUrl } from "./courier-route";
import { callPhone, openMap } from "./outside";

/** Как добраться до магазина заказа: позвонить и доехать. null — телефона или адреса нет. */
export function shopReach(shop: OrderDetail["shop"]): { call: (() => void) | null; route: (() => void) | null } {
  const phone = shop?.phone;
  const map = shop ? mapUrl({ shopGpsLat: shop.gpsLat, shopGpsLng: shop.gpsLng, shopAddress: shop.address, shopCity: shop.city }) : null;
  return { call: phone ? () => callPhone(phone) : null, route: map ? () => openMap(map) : null };
}
