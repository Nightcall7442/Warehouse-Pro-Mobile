/**
 * Точка рейса.
 *
 * Развёрнута одна — та, к которой едут: сколько взять, как доехать, кому
 * позвонить. Остальные — строками. Наличные отсюда не принимают: поле суммы
 * стояло на каждой карточке, забытое уходило магазину в долг, а агент о такой
 * доставке не узнавал вовсе. Деньги и возврат — на странице сдачи.
 */
import React from "react";
import { Text, View, type TextStyle } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { Delivery } from "../../api";
import { useMinute } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { mapUrl } from "../../lib/courier-route";
import { paymentMethodLabel } from "../../lib/order-status";
import { plural } from "../../lib/plural";
import { formatPromise, promiseState } from "../../lib/promised-delivery";
import { agreedOnDebt } from "../../lib/handover";
import { dueOf, paidOf } from "../../lib/route";
import type { RouteItem } from "../../lib/route-rows";
import { distanceText } from "../../lib/shop-list";
import { dots } from "../../lib/text";
import { formatQty } from "../../lib/units";
import { formatAmount, formatMoney } from "../../store/branding";
import type { DeliveryAction } from "../../store/offline";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { FadeInItem, PressableRow } from "../Animated";
import { GroupedCell, Row, StatePill } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { ShopAvatar } from "../kit/ShopAvatar";
import { SwipeRow, type SwipeAction } from "../kit/SwipeRow";
import { TileRow, type Tile } from "../kit/Tiles";
import { useWell } from "../kit/tone";
import { RouteMark } from "../plans/RouteMark";

export interface StopHandlers {
  expand: (orderId: number) => void;
  /** Заказ целиком: товары, просьба, переписка. */
  open: (order: Delivery) => void;
  way: (url: string) => void;
  call: (phone: string) => void;
  take: (order: Delivery) => void;
  /** Сдать заказ; back — сразу с возвратом. */
  hand: (order: Delivery, back?: boolean) => void;
  fail: (order: Delivery) => void;
}

export interface StopCellProps {
  item: Extract<RouteItem, { type: "stop" }>;
  km: number | null;
  /** Какая отметка по этому заказу сейчас уходит. */
  busy: DeliveryAction["type"] | undefined;
  /** Взять можно и сразу все: тогда эта кнопка тише. */
  quiet?: boolean;
  on: StopHandlers;
}

export const StopCell = React.memo(function StopCell(props: StopCellProps) {
  const { item } = props;
  return <GroupedCell first={item.first} last={item.last}>{item.open ? <OpenStop {...props} /> : <NextStop {...props} />}</GroupedCell>;
});

function useStopText(order: Delivery, km: number | null) {
  const t = useT();
  const lang = useLang();
  // Срок выходит сам, без ответа сервера: опоздание краснеет, пока курьер смотрит на рейс.
  const now = new Date(useMinute());
  const late = promiseState(order.promisedDeliveryAt, order.status, order.deliveredAt, now);
  const when = order.promisedDeliveryAt ? formatPromise(order.promisedDeliveryAt, now, lang) : null;
  return {
    name: order.shopName ?? t("Магазин", "Do'kon"),
    where: dots(km !== null && distanceText(km), [order.shopAddress, order.shopCity].filter(Boolean).join(", ") || t("Адрес не указан", "Manzil ko'rsatilmagan")),
    promise: when && { late: late.kind === "late", text: late.kind === "late" ? t(`Обещали ${when.toLowerCase()}`, `Va'da: ${when.toLowerCase()}`) : t(`Привезти ${when.toLowerCase()}`, `Yetkazish: ${when.toLowerCase()}`) },
  };
}

/** Точка, к которой сейчас едут. */
function OpenStop({ item, km, busy, quiet, on }: StopCellProps) {
  const { order, n, next, part } = item;
  const t = useT();
  const colors = useThemeColors();
  const { name, where, promise } = useStopText(order, km);
  const way = mapUrl(order), phone = order.shopPhone;
  const goods = order.items?.length ?? 0, weight = Number(order.totalWeightKg ?? 0);
  const tiles: Tile[] = [
    ...(way ? [{ key: "way", icon: "navigation", tone: "blue", label: t("Маршрут", "Marshrut"), onPress: () => on.way(way) } as const] : []),
    ...(phone ? [{ key: "call", icon: "phone", tone: "green", label: t("Позвонить", "Qo'ng'iroq"), onPress: () => on.call(phone) } as const] : []),
    ...(part === "way" ? [
      { key: "back", icon: "corner-up-left", tone: "amber", label: t("Возврат", "Qaytarish"), onPress: () => on.hand(order, true), disabled: busy !== undefined } as const,
      { key: "fail", icon: "x-circle", tone: "red", label: t("Не доставлено", "Yetkazilmadi"), onPress: () => on.fail(order), disabled: busy !== undefined } as const,
    ] : []),
  ];
  return (
    <FadeInItem style={{ paddingBottom: Spacing.base }}>
      <PressableRow testID={`stop-${order.id}`} onPress={() => on.open(order)} style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.base, paddingBottom: Spacing.md }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 24, marginBottom: Spacing.sm }}>
          <Text numberOfLines={1} style={{ flexShrink: 0, fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, color: next ? colors.accent.primary : colors.text.secondary }}>
            {next ? t(`${n} · следующая точка`, `${n} · keyingi nuqta`) : t(`${n} по маршруту`, `marshrut bo'yicha ${n}`)}
          </Text>
          <Text numberOfLines={1} style={{ flex: 1, textAlign: "right", fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.tertiary, fontVariant: ["tabular-nums"] }}>{order.orderNumber}</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
          <ShopAvatar id={order.shopId ?? order.id} name={name} photo={order.shopPhotoUrl} size={56} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={2} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, lineHeight: 22, color: colors.text.primary }}>{name}</Text>
            <Text numberOfLines={2} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, marginTop: 2 }}>{where}</Text>
            {goods > 0 ? <Text numberOfLines={1} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, fontVariant: ["tabular-nums"] }}>{dots(t(`${goods} ${plural(goods, "товар", "товара", "товаров")}`, `${goods} ta tovar`), weight > 0 && t(`${formatQty(Math.round(weight * 10) / 10)} кг`, `${formatQty(Math.round(weight * 10) / 10)} kg`))}</Text> : null}
          </View>
          <Feather name="chevron-right" size={18} color={colors.text.tertiary} />
        </View>
        {promise ? <Said icon="clock" text={promise.text} tone={promise.late ? "danger" : "warning"} /> : null}
        {order.notes ? <Said icon="message-square" text={order.notes} tone="info" /> : null}
        <Due order={order} />
      </PressableRow>
      {tiles.length > 0 ? <TileRow items={tiles} lines={2} style={{ paddingHorizontal: Spacing.sm, marginTop: Spacing.xs }} /> : null}
      <View style={{ flexDirection: "row", paddingHorizontal: Spacing.lg, marginTop: Spacing.base }}>
        {part === "way"
          ? <MiniButton grow height={50} tone="solid" icon="check" label={t("Доставлено", "Yetkazildi")} disabled={busy !== undefined} onPress={() => on.hand(order)} testID={`stop-done-${order.id}`} />
          : <MiniButton grow height={50} tone={quiet ? "brand" : "solid"} icon="truck" label={t("Взять в доставку", "Yetkazishga olish")} busy={busy !== undefined} onPress={() => on.take(order)} testID={`stop-take-${order.id}`} />}
      </View>
    </FadeInItem>
  );
}

/** Сколько взять у двери: при предоплате на карточке стояла полная сумма, и курьер брал лишнее. */
function Due({ order }: { order: Delivery }) {
  const t = useT();
  const colors = useThemeColors();
  const well = useWell();
  const paid = paidOf(order), due = dueOf(order);
  const how = order.paymentMethod ? paymentMethodLabel(order.paymentMethod).toLowerCase() : null;
  const small: TextStyle = { fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, fontVariant: ["tabular-nums"] };
  return (
    <View testID={`stop-due-${order.id}`} style={{ marginTop: Spacing.md, paddingHorizontal: Spacing.base, paddingVertical: Spacing.md, borderRadius: Radii.lg, borderCurve: "continuous", backgroundColor: due > 0 ? well : colors.status.successDim }}>
      {due > 0 ? (
        // Не уместились рядом — сумма уходит под слово: крупный шрифт телефона рвал её посередине.
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: Spacing.md }}>
          <Text style={[small, { flexGrow: 1 }]}>{agreedOnDebt(order) ? t("Договорились в долг", "Qarzga kelishilgan") : how ? t(`Взять · ${how}`, `Olish · ${how}`) : t("Взять", "Olish kerak")}</Text>
          <Text style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xl, lineHeight: 27, letterSpacing: -0.3, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{formatMoney(due)}</Text>
        </View>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
          <Feather name="check-circle" size={16} color={colors.status.successInk} />
          <Text style={{ flex: 1, fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, lineHeight: 21, color: colors.status.successInk }}>{t("Оплачен — денег не брать", "To'langan — pul olinmaydi")}</Text>
        </View>
      )}
      {paid > 0 ? <Text style={small}>{t(`Всего ${formatAmount(Number(order.total))}, оплачено раньше ${formatAmount(paid)}`, `Jami ${formatAmount(Number(order.total))}, avval to'langan ${formatAmount(paid)}`)}</Text> : null}
    </View>
  );
}

/** Что сказали к заказу: обещанное время, просьба. */
function Said({ icon, text, tone }: { icon: keyof typeof Feather.glyphMap; text: string; tone: "info" | "warning" | "danger" }) {
  const colors = useThemeColors();
  const ink = colors.status[`${tone}Ink`];
  return (
    <View style={{ flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.md, paddingHorizontal: Spacing.md, paddingVertical: 10, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: colors.status[`${tone}Dim`] }}>
      <Feather name={icon} size={15} color={ink} style={{ marginTop: 2 }} />
      <Text style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: tone === "info" ? colors.text.primary : ink }}>{text}</Text>
    </View>
  );
}

/** Точка дальше по рейсу: нажать — развернуть, сдвинуть — доехать или позвонить. */
function NextStop({ item, km, on }: StopCellProps) {
  const { order, n } = item;
  const t = useT();
  const colors = useThemeColors();
  const { name, where, promise } = useStopText(order, km);
  const way = mapUrl(order), phone = order.shopPhone;
  const due = dueOf(order);
  const swipe: SwipeAction[] = [
    ...(phone ? [{ key: "call", icon: "phone", tone: "success", label: t("Позвонить", "Qo'ng'iroq"), onPress: () => on.call(phone) } as const] : []),
    ...(way ? [{ key: "way", icon: "navigation", tone: "info", label: t("Маршрут", "Marshrut"), onPress: () => on.way(way) } as const] : []),
  ];
  return (
    <SwipeRow actions={swipe}>
      <Row
        testID={`stop-${order.id}`} title={name} subtitle={where} lead={<RouteMark n={n} status="ahead" next={item.next} />}
        note={promise ? { text: promise.text, color: promise.late ? colors.status.dangerInk : colors.status.warningInk } : undefined}
        value={due > 0 ? formatAmount(due) : undefined}
        side={due <= 0 ? <StatePill tone="success" label={t("Оплачен", "To'langan")} />
          : agreedOnDebt(order) ? <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.status.warningInk }}>{t("в долг", "qarzga")}</Text> : undefined}
        chevron="down" onPress={() => on.expand(order.id)}
      />
    </SwipeRow>
  );
}
