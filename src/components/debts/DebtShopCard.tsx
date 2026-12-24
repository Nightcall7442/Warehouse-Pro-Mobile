/** Магазин и его неоплаченные заказы: сумма, возраст, приём денег и звонок — в одной карточке. */
import React from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useLang, useT } from "../../i18n";
import { dayMonth, moment } from "../../lib/dates";
import type { ShopDebt } from "../../lib/my-debts";
import { callPhone } from "../../lib/outside";
import { dots } from "../../lib/text";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { Group, Row } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { ShopAvatar } from "../kit/ShopAvatar";
import { useDebtAge } from "./debt-words";

export const DebtShopCard = React.memo(function DebtShopCard({ shop, onCollect }: { shop: ShopDebt; onCollect: (shop: ShopDebt) => void }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const router = useRouter();
  const age = useDebtAge();
  const single = shop.orders.length === 1;
  return (
    <Group testID={`debt-shop-${shop.shopId}`}>
      <Row
        lead={<ShopAvatar id={shop.shopId} name={shop.name} />} title={shop.name} titleLines={2} subtitle={shop.address} value={formatMoney(shop.remaining)}
        side={<Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, lineHeight: 18, color: age.color(shop.days) }}>{age.words(shop.days)}</Text>}
        onPress={() => router.push(`/shop/${shop.shopId}`)}
      />
      {shop.orders.map(o => {
        const date = moment(o.createdAt);
        const due = o.total - o.returned;
        const more = dots(
          o.remaining < due && t(`из ${formatMoney(o.total)}`, `jami ${formatMoney(o.total)}`),
          o.returned > 0 && t(`вернули товара на ${formatMoney(o.returned)}`, `qaytarilgan tovar ${formatMoney(o.returned)}`),
          o.inHand > 0 && t(`${formatMoney(o.inHand)} взято, ждёт кассы`, `${formatMoney(o.inHand)} olingan, kassani kutmoqda`),
        );
        return (
          <Row key={o.orderId} dim chevron testID={`debt-order-${o.orderId}`} title={o.orderNumber}
            // Возраст единственного заказа уже стоит в строке магазина.
            subtitle={dots(date && dayMonth(date, lang), !single && age.words(o.days))}
            note={more ? { text: more, color: colors.text.secondary, lines: 3, wide: true } : undefined}
            value={single ? undefined : formatMoney(o.remaining)} onPress={() => router.push(`/order/${o.orderId}`)} />
        );
      })}
      <View style={{ flexDirection: "row", gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}>
        <MiniButton grow height={44} icon="check-circle" label={t("Принять оплату", "To'lovni qabul qilish")} testID={`collect-${shop.shopId}`} onPress={() => onCollect(shop)} />
        {shop.phone ? <MiniButton tone="quiet" height={44} icon="phone" style={{ width: 52 }} accessibilityLabel={t(`Позвонить: ${shop.name}`, `Qo'ng'iroq: ${shop.name}`)} onPress={() => callPhone(shop.phone ?? "")} /> : null}
      </View>
    </Group>
  );
});
