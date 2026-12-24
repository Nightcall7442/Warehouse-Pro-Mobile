/** Магазин строкой, когда его выбирают: в новом заказе и в продаже с машины. */
import React from "react";
import { useT } from "../../../i18n";
import { distanceText } from "../../../lib/shop-list";
import { dots } from "../../../lib/text";
import { formatMoney } from "../../../store/branding";
import { isLocalShopId } from "../../../store/offline";
import { useThemeColors } from "../../../store/theme";
import { CheckMark } from "../../kit/CheckMark";
import { GroupedCell, Row } from "../../kit/Group";
import { ShopAvatar } from "../../kit/ShopAvatar";

interface ShopFacts {
  id: number; name: string;
  ownerName?: string | null; address?: string | null; district?: string | null; city?: string | null;
  debt?: string | null; photoUrl?: string | null;
}

function Choice<S extends ShopFacts>({ shop, km, first, last, on, tag, onPick }: {
  shop: S; km: number | null; first: boolean; last: boolean;
  /** Уже выбран: вернулись сменить. */
  on: boolean;
  /** Начало метки строки. */
  tag: string;
  onPick: (shop: S) => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const debt = Number(shop.debt ?? 0);
  return (
    <GroupedCell first={first} last={last}>
      <Row
        testID={`${tag}-${shop.id}`} title={shop.name} onPress={() => onPick(shop)} lead={<ShopAvatar id={shop.id} name={shop.name} photo={shop.photoUrl} />}
        subtitle={dots(km === null ? null : distanceText(km), shop.address || shop.district || shop.city) || shop.ownerName}
        note={isLocalShopId(shop.id) ? { text: t("Новый · ждёт отправки", "Yangi · yuborishni kutmoqda"), color: colors.status.warningInk }
          : debt > 0 ? { text: t(`Долг ${formatMoney(debt)}`, `Qarz ${formatMoney(debt)}`), color: colors.status.dangerInk } : undefined}
        side={on ? <CheckMark on /> : undefined} chevron={!on}
      />
    </GroupedCell>
  );
}

/** memo теряет, чей это магазин, — тип возвращаем сами. */
export const ShopChoice = React.memo(Choice) as typeof Choice;
