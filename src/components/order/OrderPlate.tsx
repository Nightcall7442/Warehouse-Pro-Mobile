/**
 * Заказ одним взглядом: на сколько, в каком состоянии и что дальше.
 *
 * Состояние стояло дважды в одной строке, а путь из четырёх шагов не умещался
 * на карточке и уезжал за её край. Теперь это четыре отрезка и слова под ними.
 */
import React from "react";
import { Text, View } from "react-native";
import type { Order, OrderDetail } from "../../api";
import { useLang, useT } from "../../i18n";
import { dateTime } from "../../lib/dates";
import { holdReasonText } from "../../lib/hold-reason";
import { ORDER_PATH, orderStep } from "../../lib/order-stage";
import { orderStatusLabel } from "../../lib/order-status";
import { orderTone } from "../../lib/order-tone";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { Plate, PlatePill } from "../home/Plate";
import { usePlateText } from "../home/plate-text";
import { Money } from "../kit/Money";

export function OrderPlate({ order, decides }: {
  /** Из списка заказа пришли не все поля: чего нет, о том карточка молчит. */
  order: Order & Partial<OrderDetail>;
  /** Кому решать про удержанный заказ — тому про «не обещайте срок» не говорят. */
  decides: boolean;
}) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const { small } = usePlateText();
  const { status } = order;
  const step = orderStep(status);
  const held = status === "pending";
  const over = status === "cancelled" || status === "returned";
  const said = status === "new" ? t("Дальше — сборка на складе", "Keyingisi — omborda yig'ish")
    : status === "processing" ? t("Собирают на складе, дальше — доставка", "Omborda yig'ilmoqda, keyin — yetkazish")
    : status === "shipped" ? (order.courier ? t(`Везёт ${order.courier.name}`, `Kuryer: ${order.courier.name}`) : t("В пути к магазину", "Do'konga yo'lda"))
    : status === "delivered" && order.deliveredAt ? t(`Довезли ${dateTime(order.deliveredAt, lang)}`, `Yetkazildi: ${dateTime(order.deliveredAt, lang)}`)
    : status === "cancelled" ? t("Заказ не выполняется", "Buyurtma bajarilmaydi")
    : null;

  return (
    <View testID="order-plate">
      <Plate>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Spacing.sm, minHeight: 24 }}>
          <Text numberOfLines={1} style={[small, { flexShrink: 1 }]}>{t("Сумма заказа", "Buyurtma summasi")}</Text>
          <PlatePill tone={orderTone(status)} label={held ? t("Ждёт офиса", "Ofisni kutmoqda") : orderStatusLabel(status)} />
        </View>
        <Money value={Number(order.total) || 0} size={33} color={over ? colors.hero.inkSoft : colors.hero.ink} unitColor={colors.hero.inkSoft} />
        {step === null ? null : <Stages done={step} />}
        {held ? (
          <View style={{ marginTop: 6, gap: 2 }}>
            {order.holdReason ? <Text testID="order-hold" style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, lineHeight: 21, color: colors.hero.ink }}>{holdReasonText(order.holdReason, lang)}</Text> : null}
            {decides ? null : <Text style={small}>{t("Офис подтвердит заказ или отклонит. До этого срок доставки не обещайте.", "Ofis buyurtmani tasdiqlaydi yoki rad etadi. Ungacha yetkazish muddatini va'da qilmang.")}</Text>}
          </View>
        ) : said ? <Text testID="order-stage" style={small}>{said}</Text> : null}
      </Plate>
    </View>
  );
}

/** Путь заказа отрезками: пройденное — цветом, впереди — дорожкой. */
function Stages({ done }: { done: number }) {
  const t = useT();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const all = ORDER_PATH.length;
  return (
    <View testID="order-stages" accessible accessibilityLabel={t(`Шаг ${done} из ${all}`, `${all} qadamdan ${done}-qadam`)} style={{ flexDirection: "row", gap: 5, marginTop: 10, marginBottom: 7 }}>
      {ORDER_PATH.map((s, i) => (
        <View key={s} style={{ flex: 1, height: 5, borderRadius: 2.5, backgroundColor: i < done ? (isDark ? colors.accent.primary : colors.hero.ink) : isDark ? colors.border.default : "rgba(255,255,255,0.22)" }} />
      ))}
    </View>
  );
}
