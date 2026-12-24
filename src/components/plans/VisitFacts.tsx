/** Визит глазами супервайзера: был или нет, чем кончился, что за магазин. */
import React from "react";
import { Text, View } from "react-native";
import type { Plan } from "../../api";
import { useLang, useT } from "../../i18n";
import { mapUrl } from "../../lib/courier-route";
import { clock } from "../../lib/dates";
import { noOrderReasonText, type NoOrderReason } from "../../lib/no-order-reason";
import { callPhone, openMap } from "../../lib/outside";
import { visitState, type VisitState } from "../../lib/team-plans";
import { dots } from "../../lib/text";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { SecureImage } from "../SecureImage";
import { Group, IconTile, Row, StatePill } from "../kit/Group";
import type { StateTone } from "../kit/tone";
import { ShopAvatar } from "../kit/ShopAvatar";
import { TileRow, type Tile } from "../kit/Tiles";

const TONE: Record<VisitState, StateTone> = { visited: "success", postponed: "warning", ahead: "muted", missed: "danger" };

const stateWord = (state: VisitState, t: (ru: string, uz: string) => string): string => ({
  visited: t("Посещён", "Tashrif qilindi"), postponed: t("Отложен", "Keyinga qoldirildi"), ahead: t("Впереди", "Oldinda"), missed: t("Пропущен", "O'tkazib yuborildi"),
})[state];

export function VisitFacts({ plan, day, today, onShop }: { plan: Plan; day: string; today: string; onShop: () => void }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const state = visitState(plan, day, today);
  const at = plan.status === "visited" ? clock(plan.visitedAt) : "";
  const phone = plan.shopPhone, way = mapUrl(plan);
  const debt = Number(plan.shopDebt ?? 0) || 0;
  const tiles: Tile[] = [
    { key: "shop", icon: "shopping-bag", tone: "brand", label: t("Магазин", "Do'kon"), onPress: onShop, disabled: !plan.shopId },
    ...(phone ? [{ key: "call", icon: "phone", tone: "green", label: t("Позвонить", "Qo'ng'iroq"), onPress: () => callPhone(phone) } as const] : []),
    ...(way ? [{ key: "way", icon: "navigation", tone: "blue", label: t("Маршрут", "Marshrut"), onPress: () => openMap(way) } as const] : []),
  ];
  return (
    <View style={{ gap: Spacing.lg }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
        <ShopAvatar id={plan.shopId ?? plan.id} name={plan.shopName ?? ""} photo={plan.shopPhotoUrl} size={56} />
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary }}>{dots(plan.shopAddress, plan.shopCity) || t("Адрес не указан", "Manzil ko'rsatilmagan")}</Text>
          <View style={{ flexDirection: "row" }}><StatePill tone={TONE[state]} label={dots(stateWord(state, t), at)} /></View>
        </View>
      </View>
      <TileRow items={tiles} />
      <Group>
        {plan.status === "visited" ? (
          plan.hasOrder
            ? <Row lead={<IconTile icon="shopping-cart" tone="green" size={34} />} title={t("Заказ оформлен", "Buyurtma olingan")} />
            : <Row lead={<IconTile icon="slash" tone="amber" size={34} />} title={t("Без заказа", "Buyurtmasiz")} subtitle={noOrderReasonText(plan.noOrderReason as NoOrderReason | null | undefined, plan.noOrderNote, lang)} />
        ) : null}
        <Row lead={<IconTile icon="credit-card" tone={debt > 0 ? "red" : "teal"} size={34} />} title={t("Долг магазина", "Do'kon qarzi")} value={debt > 0 ? formatMoney(debt) : t("нет", "yo'q")} valueColor={debt > 0 ? colors.status.dangerInk : colors.text.secondary} />
        {plan.notes ? (
          <View style={{ flexDirection: "row", gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}>
            <IconTile icon="message-square" tone="blue" size={34} />
            <Text style={{ flex: 1, alignSelf: "center", fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.primary }}>{plan.notes}</Text>
          </View>
        ) : null}
      </Group>
      {plan.photoUrl ? <SecureImage uri={plan.photoUrl} style={{ width: "100%", aspectRatio: 4 / 3, borderRadius: Radii.xl }} resizeMode="cover" /> : null}
    </View>
  );
}
