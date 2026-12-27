import React from "react";
import { View, Text } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors } from "../store/theme";
import { Typography, Spacing, type ThemeColors } from "../theme";
import { useT, useLang } from "../i18n";
import { formatMoney } from "../store/branding";
import type { ShopLight, ShopLightColor } from "../api";
import { useToday } from "../hooks/useToday";
import { lightColorLabel, lightReasonText, SHOP_LIGHT_RULES } from "../lib/shop-light";
import { isNoOrderReason, noOrderReasonText } from "../lib/no-order-reason";
import { plural } from "../lib/plural";
import { lightStamp } from "../lib/shop-light-cache";
import { dayDate } from "../lib/team-plans";
import { FactRow } from "./kit/FactRow";
import { Group, IconTile } from "./kit/Group";
import type { Tone } from "./kit/tone";

/*
  Светофор магазина: точка у названия в списке и сводка в карточке.

  ── Что было ────────────────────────────────────────────────────────────────

  У прилавка агент видел только сумму долга. Что часть его просрочена, что
  лимит почти выбран, что магазин месяц не заказывает при обычной неделе —
  узнавал, когда заказ уже вставал на проверку офиса, или не узнавал вовсе.

  ── Как теперь ──────────────────────────────────────────────────────────────

  Цвет и причины считает сервер (shop.light / shop.lights), правила и фразы —
  копия контракта веба (lib/shop-light). Здесь ничего не считается: экран
  печатает цвет, причину словами и цифры, из которых она сложилась, — как
  ShopLight.tsx веба (#155). Без связи — последний полученный ответ с
  пометкой «на {время}» (hooks/useShopLights).

  Просрочка, лимит и отсрочка стоят на плашке долга (shop/DebtPlate): рядом с
  самим долгом они отвечают, сколько ещё можно взять.
*/

const LOOK: Record<ShopLightColor, readonly [keyof typeof Feather.glyphMap, Tone, "dangerInk" | "warningInk" | "successInk"]> = {
  red: ["alert-octagon", "red", "dangerInk"], yellow: ["alert-triangle", "amber", "warningInk"], green: ["check-circle", "green", "successInk"],
};

function tone(colors: ThemeColors, color: ShopLightColor): { fill: string; subtle: string } {
  if (color === "red") return { fill: colors.status.danger, subtle: colors.status.dangerDim };
  if (color === "yellow") return { fill: colors.status.warning, subtle: colors.status.warningDim };
  return { fill: colors.status.success, subtle: colors.status.successDim };
}

const money = (n: number) => formatMoney(n);

/** Замечаний нет. Про «свой ритм» говорим, только когда он известен: у нового магазина заказов ещё не было. */
function calmText(light: ShopLight, t: ReturnType<typeof useT>): string {
  if (light.daysSinceOrder === null) return t("Долг в норме, заказов ещё не было", "Qarz me'yorida, buyurtma hali bo'lmagan");
  if (light.usualIntervalDays === null) return t("Долг в норме, заказов пока мало", "Qarz me'yorida, buyurtmalar hozircha kam");
  return t("Долг в норме, заказывает в своём ритме", "Qarz me'yorida, buyurtmalar odatdagi maromda");
}

/** Точка у названия магазина в списке. Нет светофора (чужой магазин, нет ответа и копии) — ничего. */
export function ShopLightDot({ light }: { light: ShopLight | undefined }) {
  const colors = useThemeColors();
  const t = useT();
  const lang = useLang();
  if (!light) return null;
  const summary = light.reasons.length === 0
    ? calmText(light, t)
    : light.reasons.map(r => lightReasonText(r, lang, money)).join("; ");
  const { fill, subtle } = tone(colors, light.color);
  return (
    <View
      testID={`shop-light-dot-${light.color}`}
      accessibilityRole="image"
      accessibilityLabel={`${lightColorLabel(light.color, lang)}. ${summary}`}
      style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: fill, borderWidth: 2, borderColor: subtle, flexShrink: 0 }}
    />
  );
}

/** Сводка светофора — карточка «можно ли грузить». savedAt — ответ не свежий, «на {время}». */
export function ShopLightCard({ light, savedAt }: { light: ShopLight; savedAt: string | null }) {
  const today = useToday();
  const colors = useThemeColors();
  const t = useT();
  const lang = useLang();
  const [icon, tint, ink] = LOOK[light.color];
  const last = light.lastNoOrder;
  const small = { fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18 } as const;
  const days = (n: number) => t(`${n} ${plural(n, "день", "дня", "дней")}`, `${n} kun`);

  return (
    <Group testID={`shop-light-${light.color}`}>
      <View style={{ flexDirection: "row", gap: Spacing.md, padding: Spacing.lg }}>
        <IconTile icon={icon} tone={tint} size={44} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[small, { color: colors.text.secondary }]}>{t("Можно ли грузить", "Yuklash mumkinmi")}</Text>
          <Text testID="shop-light-label" style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, lineHeight: 23, color: colors.status[ink] }}>{lightColorLabel(light.color, lang)}</Text>
          <View style={{ marginTop: 6, gap: 4 }}>
            {light.reasons.length === 0 ? <Text style={[small, { color: colors.text.secondary }]}>{calmText(light, t)}</Text> : light.reasons.map(r => (
              <View key={r.code} style={{ flexDirection: "row", gap: Spacing.sm }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, marginTop: 6, backgroundColor: r.code === "overdue" || r.code === "over_limit" ? colors.status.danger : colors.status.warning }} />
                <Text style={[small, { flex: 1, color: colors.text.primary }]}>{lightReasonText(r, lang, money)}</Text>
              </View>
            ))}
          </View>
          {light.color === "red" && light.overdue > 0 && light.holdsOrders ? (
            <Text style={[small, { marginTop: 6, color: colors.text.secondary }]}>
              {t("Новый заказ встанет на проверку офиса — включена «стоп отгрузки».", "Yangi buyurtma ofis tekshiruviga tushadi — «jo'natishni to'xtatish» yoqilgan.")}
            </Text>
          ) : null}
          {savedAt ? (
            <View testID="shop-light-stamp" style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 6 }}>
              <Feather name="clock" size={12} color={colors.text.tertiary} />
              <Text style={[small, { color: colors.text.tertiary }]}>{t(`на ${lightStamp(savedAt, dayDate(today))}`, `${lightStamp(savedAt, dayDate(today))} holatiga`)}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <FactRow icon="clock" label={t("С прошлого заказа", "Oxirgi buyurtmadan beri")}
        value={light.daysSinceOrder == null ? t("заказов нет", "buyurtma yo'q") : days(light.daysSinceOrder)}
        note={light.usualIntervalDays != null ? t("обычно раз в", "odatda har") + " " + (light.usualIntervalDays === 1 ? t("день", "kuni") : t(`${light.usualIntervalDays} ${plural(light.usualIntervalDays, "день", "дня", "дней")}`, `${light.usualIntervalDays} kunda`)) : t("ритм не ясен: мало заказов", "maromi noma'lum: buyurtma kam")} />
      <FactRow icon="trending-up" label={t("Средний чек", "O'rtacha chek")}
        value={light.avgCheck == null ? "—" : money(light.avgCheck)}
        note={t(`${light.avgCheckOrders} ${plural(light.avgCheckOrders, "заказ", "заказа", "заказов")} за ${SHOP_LIGHT_RULES.AVG_CHECK_DAYS} дней`, `${SHOP_LIGHT_RULES.AVG_CHECK_DAYS} kunda ${light.avgCheckOrders} ta buyurtma`)} />
      <FactRow icon="x-circle" label={t("Визит без заказа", "Buyurtmasiz tashrif")}
        value={last && isNoOrderReason(last.reason) ? noOrderReasonText(last.reason, last.note, lang) : last ? "—" : t("не было", "bo'lmagan")}
        note={last ? last.date.slice(0, 10).split("-").reverse().join(".") : null} />
    </Group>
  );
}
