/** Последние заказы магазина: что взяли, когда и чем кончилось. Нажатие открывает заказ. */
import React, { useState } from "react";
import { useRouter } from "expo-router";
import { useShopOrders } from "../../hooks/useShopOrders";
import { useLang, useT } from "../../i18n";
import { dayMonth, moment } from "../../lib/dates";
import { dots } from "../../lib/text";
import { orderStatusLabel } from "../../lib/order-status";
import { orderTone } from "../../lib/order-tone";
import { formatMoney } from "../../store/branding";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, Row, RowsSkeleton, SectionHead, StatePill } from "../kit/Group";

const FEW = 3;

export function ShopOrders({ shopId, role }: { shopId: number; role: string | undefined }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const { orders, more, failed, off } = useShopOrders(shopId, role);
  const [whole, setWhole] = useState(false);
  if (off) return null;
  const shown = whole ? orders : orders?.slice(0, FEW);
  const hidden = (orders?.length ?? 0) - FEW;
  const day = (iso: string) => { const at = moment(iso); return at ? dayMonth(at, lang) : null; };
  return (
    <>
      <SectionHead title={t("Последние заказы", "Oxirgi buyurtmalar")} count={orders && orders.length > 0 ? String(orders.length + more) : undefined} />
      {failed ? <Group><EmptyNote compact icon="wifi-off" tone="amber" title={t("Заказы не загрузились", "Buyurtmalar yuklanmadi")} text={t("Потяните вниз, чтобы обновить.", "Yangilash uchun pastga torting.")} /></Group>
        : !shown ? <RowsSkeleton count={FEW} lead={0} />
        : shown.length === 0 ? <Group><EmptyNote compact icon="clipboard" title={role === "agent" ? t("Ваших заказов здесь ещё не было", "Bu yerda sizning buyurtmangiz hali bo'lmagan") : t("Заказов ещё не было", "Buyurtma hali bo'lmagan")} /></Group>
        : (
          <Group testID="shop-orders">
            {shown.map(o => (
              <Row key={o.id} testID={`shop-order-${o.id}`} title={formatMoney(o.total)} subtitle={dots(day(o.createdAt), o.orderNumber)}
                side={<StatePill label={o.status === "pending" ? t("Ждёт офиса", "Ofisni kutmoqda") : orderStatusLabel(o.status)} tone={orderTone(o.status)} />}
                chevron onPress={() => router.push({ pathname: "/order/[id]", params: { id: String(o.id) } })} />
            ))}
            {!whole && hidden > 0 ? <Row testID="shop-orders-more" title={t(`Показать ещё ${hidden}`, `Yana ${hidden} tasini ko'rsatish`)} chevron="down" onPress={() => setWhole(true)} /> : null}
          </Group>
        )}
    </>
  );
}
