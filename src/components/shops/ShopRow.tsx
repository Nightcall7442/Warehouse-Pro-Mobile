/** Магазин строкой: лицо, имя, далеко ли, долг. Нажатие открывает карточку, свайп влево — звонок и маршрут. */
import React from "react";
import { View } from "react-native";
import type { Shop, ShopLight } from "../../api";
import { useT } from "../../i18n";
import { mapUrl } from "../../lib/courier-route";
import { callPhone, openMap } from "../../lib/outside";
import { distanceText } from "../../lib/shop-list";
import { dots } from "../../lib/text";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { ShopLightDot } from "../ShopLight";
import { GroupedCell, Row, StatePill } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { ShopAvatar } from "../kit/ShopAvatar";
import { SwipeRow, type SwipeAction } from "../kit/SwipeRow";

export const ShopRow = React.memo(function ShopRow({ shop, km, light, first, last, onOpen, onOrder }: {
  shop: Shop; km: number | null; light?: ShopLight; first: boolean; last: boolean;
  onOpen: (shop: Shop) => void;
  /** Нет — роль не продаёт: корзины в строке не будет. */
  onOrder?: (shop: Shop) => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const debt = Number(shop.debt ?? 0);
  const inactive = shop.status === "inactive";
  const map = mapUrl({ shopGpsLat: shop.gpsLat, shopGpsLng: shop.gpsLng, shopAddress: shop.address, shopCity: shop.city });
  const actions: SwipeAction[] = [];
  if (shop.phone) actions.push({ key: "call", icon: "phone", label: t("Позвонить", "Qo'ng'iroq"), tone: "success", onPress: () => callPhone(shop.phone!) });
  if (map) actions.push({ key: "map", icon: "navigation", label: t("Маршрут", "Marshrut"), tone: "info", onPress: () => openMap(map) });
  return (
    <GroupedCell first={first} last={last}>
      <SwipeRow actions={actions}>
        <Row
          testID={`shop-row-${shop.id}`} title={shop.name} dim={inactive} onPress={() => onOpen(shop)}
          subtitle={dots(km === null ? null : distanceText(km), shop.address || shop.district || shop.city) || shop.ownerName}
          note={debt > 0 ? { text: t("Долг", "Qarz") + " " + formatMoney(debt), color: colors.status.dangerInk } : undefined}
          lead={
            <View>
              <ShopAvatar id={shop.id} name={shop.name} photo={shop.photoUrl} />
              {/* Светофор — точкой на углу: можно ли грузить, видно не открывая карточку. Ободок цветом строки. */}
              {light ? <View style={{ position: "absolute", right: -3, bottom: -3, padding: 2, borderRadius: 8, backgroundColor: colors.bg.card }}><ShopLightDot light={light} /></View> : null}
            </View>
          }
          side={inactive ? <StatePill tone="muted" label={t("Неактив", "Nofaol")} /> : undefined}
          action={!inactive && onOrder ? <MiniButton icon="shopping-cart" onPress={() => onOrder(shop)} accessibilityLabel={t(`Новый заказ: ${shop.name}`, `Yangi buyurtma: ${shop.name}`)} /> : undefined}
          chevron={inactive || !onOrder}
        />
      </SwipeRow>
    </GroupedCell>
  );
});
