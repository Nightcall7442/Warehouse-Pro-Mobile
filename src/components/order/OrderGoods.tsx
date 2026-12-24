/** Что в заказе и как сложилась сумма — одним чеком: строки, скидка, итог, оплачено и сколько осталось. */
import React from "react";
import { Text, View, type TextStyle } from "react-native";
import type { OrderDetail } from "../../api";
import { useLang, useT } from "../../i18n";
import { minus } from "../../lib/minus";
import { discountText } from "../../lib/order-edit";
import { returnReasonText } from "../../lib/return-reason";
import { formatQty, unitShort } from "../../lib/units";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { SumLine } from "../director/SumLine";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, SectionHead } from "../kit/Group";
import { ProductPic } from "../kit/ProductPic";

export function OrderGoods({ order }: { order: OrderDetail }) {
  const t = useT();
  const items = order.items ?? [];
  return (
    <View>
      <SectionHead title={t("Товары", "Tovarlar")} count={items.length ? String(items.length) : undefined} />
      <Group testID="order-goods">
        {items.length ? items.map(i => <Line key={i.id} item={i} />) : <EmptyNote compact icon="package" title={t("Список товаров недоступен", "Tovarlar ro'yxati mavjud emas")} />}
        <Receipt order={order} />
      </Group>
    </View>
  );
}

function Line({ item }: { item: OrderDetail["items"][number] }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const unit = unitShort(item.unit, lang);
  const ordered = Number(item.quantity);
  const given = item.deliveredQuantity == null ? ordered : Number(item.deliveredQuantity);
  const short = given < ordered;
  const small: TextStyle = { fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, fontVariant: ["tabular-nums"] };
  return (
    <View testID={`order-item-${item.id}`} style={{ flexDirection: "row", gap: Spacing.md, paddingHorizontal: Spacing.base, paddingVertical: Spacing.md }}>
      <ProductPic photo={item.photoUrl} size={48} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={2} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, lineHeight: 20, color: colors.text.primary }}>{item.productName}</Text>
        {item.productCode ? <Text selectable numberOfLines={1} style={[small, { color: colors.text.tertiary }]}>{item.productCode}</Text> : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: Spacing.sm }}>
          <Text style={[small, { flexGrow: 1 }]}>
            <Text style={short ? { textDecorationLine: "line-through", color: colors.text.tertiary } : undefined}>{formatQty(ordered)} {unit}</Text>
            {short ? null : ` × ${formatMoney(item.unitPrice)}`}
          </Text>
          <Text style={{ marginLeft: "auto", fontFamily: Typography.fontBold, fontSize: Typography.size.md, lineHeight: 21, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{formatMoney(item.subtotal)}</Text>
        </View>
        {short ? <Text style={[small, { fontFamily: Typography.fontSemibold, color: colors.status.warningInk }]}>{t("Отдано", "Berildi")}: {formatQty(given)} {unit} × {formatMoney(item.unitPrice)}</Text> : null}
        {/* Вернули весь заказ — причина одна и стоит над чеком (OrderTroubles), а не у каждой строки. */}
        {item.returnReason && short ? <Text style={[small, { color: colors.status.dangerInk }]}>{returnReasonText(item.returnReason, lang)}</Text> : null}
      </View>
    </View>
  );
}

function Receipt({ order }: { order: OrderDetail }) {
  const t = useT();
  const colors = useThemeColors();
  const total = Number(order.total) || 0;
  const off = Number(order.discount ?? 0);
  const share = formatQty(discountText(order));
  const paid = Number(order.paidTotal ?? 0);
  // Старый сервер возвратов не присылает: «осталось» без них просило бы деньги за возвращённый товар.
  const back = order.returnedTotal === undefined ? null : Number(order.returnedTotal);
  const left = back === null || order.status === "cancelled" || order.status === "returned" || (paid <= 0 && back <= 0) ? null : Math.max(0, total - paid - back);
  return (
    <View testID="order-receipt" style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: Spacing.md }}>
      {off > 0 ? <>
        <SumLine label={t("Сумма товаров", "Tovarlar summasi")} value={formatMoney(order.subtotal)} />
        <SumLine label={t(`Скидка ${share} %`, `Chegirma ${share} %`)} value={minus(off)} color={colors.status.successInk} />
      </> : null}
      <SumLine total={off > 0} strong label={t("Итого", "Jami")} value={formatMoney(total)} />
      {paid > 0 ? <SumLine label={t("Оплачено", "To'langan")} value={minus(paid)} /> : null}
      {back ? <SumLine label={t("Вернули товаром", "Tovar qaytarilgan")} value={minus(back)} /> : null}
      {left !== null ? <SumLine total label={left > 0 ? t("Осталось оплатить", "To'lash qoldi") : t("Оплачен полностью", "To'liq to'langan")} value={formatMoney(left)} color={left > 0 ? undefined : colors.status.successInk} /> : null}
    </View>
  );
}
