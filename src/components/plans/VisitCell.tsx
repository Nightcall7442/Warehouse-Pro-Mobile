/**
 * Визит в маршруте.
 *
 * Развёрнут один — следующий: лицо магазина, что о нём знать, куда нажать.
 * Остальные — строками. Раньше кнопки «Отложить» и «Готово» стояли у каждого
 * из десяти, ни до магазина, ни до карты, ни до телефона отсюда было не
 * добраться, а просьбу супервайзера к визиту экран не показывал вовсе.
 */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { Plan } from "../../api";
import type { VisitAction } from "../../store/visit-queue";
import { useLang, useT } from "../../i18n";
import type { PlanItem } from "../../lib/day-plan";
import { clock } from "../../lib/dates";
import { noOrderReasonLabel, type NoOrderReason } from "../../lib/no-order-reason";
import { distanceText } from "../../lib/shop-list";
import { dots } from "../../lib/text";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { FadeInItem, PressableRow } from "../Animated";
import { SecureImage } from "../SecureImage";
import { GroupedCell, Row, StatePill } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { ShopAvatar } from "../kit/ShopAvatar";
import { SwipeRow } from "../kit/SwipeRow";
import { TileRow, type Tile } from "../kit/Tiles";
import { QueueNote } from "./QueueNote";
import { RouteMark } from "./RouteMark";

export interface VisitHandlers {
  expand: (planId: number) => void;
  shop: (plan: Plan) => void;
  /** Нет — у мерчандайзера: он смотрит полки и заказов не оформляет. */
  order?: (plan: Plan) => void;
  way: (url: string) => void;
  call: (phone: string) => void;
  done: (plan: Plan) => void;
  /** Нет — у мерчандайзера: снимок полки — часть его отчёта. */
  photo?: (plan: Plan) => void;
  postpone: (plan: Plan) => void;
  restore: (plan: Plan) => void;
}

export interface VisitCellProps {
  item: Extract<PlanItem, { type: "visit" }>;
  km: number | null;
  phone: string | null;
  photo: string | null;
  /** Ссылка на карту; нет ни точки, ни адреса — null. */
  way: string | null;
  action?: VisitAction;
  busy: boolean;
  on: VisitHandlers;
}

export const VisitCell = React.memo(function VisitCell(props: VisitCellProps) {
  const { item, action } = props;
  return (
    <GroupedCell first={item.first} last={item.last}>
      {item.part === "ahead" ? (item.open ? <OpenVisit {...props} /> : <NextRow {...props} />) : <PastRow {...props} />}
      {action ? <QueueNote action={action} /> : null}
    </GroupedCell>
  );
});

const debtOf = (plan: Plan): number => Number(plan.shopDebt ?? 0) || 0;

function useVisitText(plan: Plan, km: number | null) {
  const t = useT();
  return {
    name: plan.shopName ?? t("Магазин", "Do'kon"),
    where: dots(km !== null && distanceText(km), plan.shopAddress || t("Адрес не указан", "Manzil ko'rsatilmagan")),
    debt: debtOf(plan) > 0 ? t("Долг", "Qarz") + " " + formatMoney(plan.shopDebt) : null,
  };
}

/** Визит, на который сейчас едут. */
function OpenVisit({ item, km, phone, photo, way, busy, on }: VisitCellProps) {
  const t = useT();
  const colors = useThemeColors();
  const { plan, n } = item.stop;
  const { name, where, debt } = useVisitText(plan, km);
  const tiles: Tile[] = [
    ...(on.order ? [{ key: "order", icon: "shopping-cart", tone: "brand", label: t("Заказ", "Buyurtma"), onPress: () => on.order?.(plan) } as const] : []),
    ...(way ? [{ key: "way", icon: "navigation", tone: "blue", label: t("Маршрут", "Marshrut"), onPress: () => on.way(way) } as const] : []),
    ...(phone ? [{ key: "call", icon: "phone", tone: "green", label: t("Позвонить", "Qo'ng'iroq"), onPress: () => on.call(phone) } as const] : []),
    { key: "later", icon: "clock", tone: "amber", label: t("Отложить", "Keyinga"), onPress: () => on.postpone(plan), disabled: busy },
  ];
  return (
    <FadeInItem style={{ paddingBottom: Spacing.base }}>
      <PressableRow onPress={() => on.shop(plan)} disabled={!plan.shopId} style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.base, paddingBottom: Spacing.md }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 24, marginBottom: Spacing.sm }}>
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, color: item.next ? colors.accent.primary : colors.text.secondary }}>
            {item.next ? t(`${n} · следующий визит`, `${n} · keyingi tashrif`) : t(`${n} по маршруту`, `marshrut bo'yicha ${n}`)}
          </Text>
          {plan.hasOrder ? <StatePill tone="success" label={t("Заказ есть", "Buyurtma bor")} /> : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
          <ShopAvatar id={plan.shopId ?? plan.id} name={name} photo={photo} size={56} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={2} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, lineHeight: 22, color: colors.text.primary }}>{name}</Text>
            <Text numberOfLines={2} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, marginTop: 2 }}>{where}</Text>
            {debt ? <Text numberOfLines={1} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, lineHeight: 19, color: colors.status.dangerInk, fontVariant: ["tabular-nums"] }}>{debt}</Text> : null}
          </View>
          {plan.shopId ? <Feather name="chevron-right" size={18} color={colors.text.tertiary} /> : null}
        </View>
        {plan.notes ? (
          <View style={{ flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.md, padding: Spacing.md, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: colors.status.infoDim }}>
            <Feather name="message-square" size={15} color={colors.status.infoInk} style={{ marginTop: 2 }} />
            <Text style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.primary }}>{plan.notes}</Text>
          </View>
        ) : null}
      </PressableRow>
      <TileRow items={tiles} style={{ paddingHorizontal: Spacing.sm, marginTop: Spacing.xs }} />
      <View style={{ flexDirection: "row", gap: Spacing.sm, paddingHorizontal: Spacing.lg, marginTop: Spacing.base }}>
        <MiniButton grow height={50} tone="solid" icon="check" label={t("Готово", "Tayyor")} busy={busy} onPress={() => on.done(plan)} />
        {on.photo ? <MiniButton height={50} icon="camera" accessibilityLabel={t("Отметить с фото", "Foto bilan belgilash")} disabled={busy} onPress={() => on.photo?.(plan)} style={{ width: 58 }} /> : null}
      </View>
    </FadeInItem>
  );
}

/** Визит дальше по маршруту: нажать — развернуть, сдвинуть — отметить. */
function NextRow({ item, km, busy, on }: VisitCellProps) {
  const t = useT();
  const colors = useThemeColors();
  const { plan, n } = item.stop;
  const { name, where, debt } = useVisitText(plan, km);
  return (
    <SwipeRow actions={busy ? [] : [
      { key: "later", icon: "clock", tone: "warning", label: t("Отложить", "Keyinga"), onPress: () => on.postpone(plan) },
      { key: "done", icon: "check", tone: "brand", label: t("Готово", "Tayyor"), onPress: () => on.done(plan) },
    ]}>
      <Row
        title={name} subtitle={where} lead={<RouteMark n={n} status={plan.status} />}
        note={debt ? { text: debt, color: colors.status.dangerInk } : undefined}
        side={
          <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
            {plan.hasOrder ? <StatePill tone="success" label={t("Заказ есть", "Buyurtma bor")} /> : null}
            <Feather name="chevron-down" size={18} color={colors.text.tertiary} />
          </View>
        }
        onPress={() => on.expand(plan.id)}
      />
    </SwipeRow>
  );
}

/** Отложенный можно вернуть; пройденный говорит, когда и чем кончилось. */
function PastRow({ item, km, busy, on }: VisitCellProps) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const { plan, n } = item.stop;
  const { name, where } = useVisitText(plan, km);
  const passed = item.part === "passed";
  const why = passed && !plan.hasOrder && plan.noOrderReason ? noOrderReasonLabel(plan.noOrderReason as NoOrderReason, lang) : null;
  return (
    <Row
      title={name} titleLines={passed ? 1 : 2} dim={passed} lead={<RouteMark n={n} status={plan.status} />}
      subtitle={passed ? dots(clock(plan.visitedAt), plan.photoUrl && t("с фото", "rasm bilan"), plan.shopAddress) : where}
      note={why ? { text: t("Без заказа", "Buyurtmasiz") + ": " + (plan.noOrderNote || why).toLowerCase(), color: colors.text.tertiary } : undefined}
      side={passed
        ? plan.photoUrl ? <SecureImage uri={plan.photoUrl} style={{ width: 40, height: 40, borderRadius: Radii.sm }} resizeMode="cover" /> : plan.hasOrder ? <StatePill tone="success" label={t("Заказ", "Buyurtma")} /> : undefined
        : undefined}
      action={passed ? undefined : <MiniButton label={t("Вернуть", "Qaytarish")} height={36} busy={busy} onPress={() => on.restore(plan)} />}
      actionWidth={passed ? undefined : 92}
      onPress={plan.shopId ? () => on.shop(plan) : undefined}
    />
  );
}
