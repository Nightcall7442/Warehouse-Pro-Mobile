import React from "react";
import { View, Text } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import {
  Typography,
  Spacing,
  Radii,
  ThemeColors,
} from "../../theme";
import { Card, IconCircle } from "../ui";
import { FadeInItem } from "../Animated";
import { money, makeStyles } from "./OrderStyles";
import { unitShort } from "../../lib/units";
import { useT } from "../../i18n";
import { minus } from "../../lib/minus";
import type { OrderDetail } from "../../api";

/** Single product line in the order */
function ItemRow({ name, code, qty, price, discount, total, colors, unit, deliveredQty, returnReason }: {
  name: string; code?: string; qty: number; price: number; discount?: number; total: number; colors: ThemeColors;
  unit?: string; deliveredQty?: number | null; returnReason?: string | null;
}) {
  const t = useT();
  const styles = makeStyles(colors);
  // Единица — из общего справочника. Своя таблица была здесь третьей копией и
  // расходилась с остальными: ящик (box) и блок (block) назывались одним словом
  // «блок», и агент, сверяя позицию с накладной, различить их не мог.
  const unitName = unitShort(unit);
  const hasPartial = deliveredQty != null && deliveredQty < qty;
  return (
    <View style={styles.itemRow}>
      <View style={styles.itemLeft}>
        <Text style={styles.itemName} numberOfLines={2}>{name}</Text>
        {code && <Text style={styles.itemCode}>{code}</Text>}
        <View style={styles.itemMeta}>
          {hasPartial ? (
            <View>
              <Text style={[styles.itemQty, { textDecorationLine: "line-through", color: colors.text.muted }]}>{qty} {unitName}</Text>
              <Text style={[styles.itemQty, { color: colors.status.warning, fontFamily: Typography.fontBold }]}>{t("Отдано", "Berildi")}: {deliveredQty} {unitName}</Text>
              {returnReason && <Text style={[styles.itemCode, { color: colors.status.danger, marginTop: 2 }]}>{returnReason}</Text>}
            </View>
          ) : (
            <Text style={styles.itemQty}>{qty} {unitName}</Text>
          )}
          {!!discount && discount > 0 && (
            <View style={styles.discountChip}>
              <Feather name="tag" size={10} color={colors.status.success} />
              <Text style={styles.discountText}>−{discount}%</Text>
            </View>
          )}
        </View>
      </View>
      <View style={styles.itemRight}>
        <Text style={styles.itemTotal}>{money(total)}</Text>
        <Text style={styles.itemPrice}>{money(price)} / {unitName}</Text>
      </View>
    </View>
  );
}

/** Items list card */
export function OrderItemsList({ order, colors }: { order: OrderDetail; colors: ThemeColors }) {
  const t = useT();
  return (
    <FadeInItem delay={40}>
      {order.items && order.items.length > 0 ? (
        <Card style={{ marginBottom: Spacing.sm, padding: 0, overflow: "hidden" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: Spacing.base, paddingBottom: 12 }}>
            <IconCircle name="package" size={15} variant="brand" />
            <Text style={{ fontSize: Typography.size.sm, fontFamily: Typography.fontSemibold, color: colors.text.primary }}>{t("Товары", "Tovarlar")} ({order.items.length})</Text>
          </View>
          <View style={{ height: 1, backgroundColor: colors.border.subtle, marginHorizontal: Spacing.base }} />
          {order.items.map((item, idx) => (
            <View key={item.id ?? idx}>
              <ItemRow
                name={item.productName}
                code={item.productCode}
                qty={Number(item.quantity)}
                price={Number(item.unitPrice) || 0}
                total={Number(item.subtotal) || 0}
                colors={colors}
                unit={item.unit}
                deliveredQty={item.deliveredQuantity == null ? item.deliveredQuantity : Number(item.deliveredQuantity)}
                returnReason={item.returnReason}
              />
              {idx < order.items.length - 1 && <View style={{ height: 1, backgroundColor: colors.border.subtle, marginHorizontal: Spacing.base }} />}
            </View>
          ))}
        </Card>
      ) : (
        <Card style={{ marginBottom: Spacing.sm, alignItems: "center", paddingVertical: 32, gap: 10 }}>
          <Feather name="package" size={28} color={colors.text.muted} />
          <Text style={{ fontSize: Typography.size.sm, color: colors.text.muted }}>{t("Список товаров недоступен", "Tovarlar ro'yxati mavjud emas")}</Text>
        </Card>
      )}
    </FadeInItem>
  );
}

/** Итог заказа; discount — суммой, как её хранит сервер. */
export function OrderFinancialSummary({ order, subtotal, discount, colors }: {
  order: OrderDetail; subtotal: number; discount: number; colors: ThemeColors;
}) {
  const t = useT();
  // Было «−2.349716075974153%» и ни слова о сумме: процент выводится из суммы и ровным не бывает.
  const pct = subtotal > 0 ? String(Math.round((discount / subtotal) * 1000) / 10).replace(".", ",") : "0";
  return (
    <FadeInItem delay={80}>
      <Card style={{ marginBottom: Spacing.sm, padding: 0, overflow: "hidden" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: Spacing.base, paddingBottom: 12 }}>
          <IconCircle name="dollar-sign" size={15} variant="brand" />
          <Text style={{ fontSize: Typography.size.sm, fontFamily: Typography.fontSemibold, color: colors.text.primary }}>{t("Итог", "Yakun")}</Text>
        </View>
        <View style={{ height: 1, backgroundColor: colors.border.subtle, marginHorizontal: Spacing.base }} />
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: Spacing.base, paddingVertical: 10 }}>
          <Text style={{ fontSize: Typography.size.sm, color: colors.text.secondary }}>{t("Сумма товаров", "Tovarlar summasi")}</Text>
          <Text style={{ fontSize: Typography.size.sm, fontFamily: Typography.fontMedium, color: colors.text.primary }}>{money(subtotal)}</Text>
        </View>
        {discount > 0 && (
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: Spacing.base, paddingVertical: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Feather name="tag" size={13} color={colors.status.success} />
              <Text style={{ fontSize: Typography.size.sm, color: colors.status.success }}>{t("Скидка", "Chegirma")} {pct}%</Text>
            </View>
            <Text style={{ fontSize: Typography.size.sm, fontFamily: Typography.fontMedium, color: colors.status.success }}>{minus(discount)}</Text>
          </View>
        )}
        <View style={{ height: 1, backgroundColor: colors.border.default, marginHorizontal: Spacing.base, marginVertical: 4 }} />
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: Spacing.base, paddingBottom: Spacing.base, paddingTop: 10 }}>
          <Text style={{ fontSize: Typography.size.base, fontFamily: Typography.fontBold, color: colors.text.primary }}>{t("Итого", "Jami")}</Text>
          <View style={{ backgroundColor: colors.accent.primary, borderRadius: Radii.md, paddingHorizontal: 14, paddingVertical: 7 }}>
            {/* Плашка итога залита фирменным цветом — цифра подбирается по
                его яркости, иначе у светлого бренда сумма пропадает. */}
            <Text style={{ fontSize: Typography.size.base, fontFamily: Typography.fontBold, color: colors.brand.ink }}>{money(order.total)}</Text>
          </View>
        </View>
      </Card>
    </FadeInItem>
  );
}
