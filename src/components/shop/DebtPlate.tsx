/**
 * Долг магазина: сколько, сколько просрочено и сколько ещё можно взять в долг.
 *
 * Было пять плашек друг под другом — «ТЕКУЩИЙ ДОЛГ», «По вашим заказам», «Из
 * них просрочено», «Кредитный лимит» — и ответ «сколько ещё можно» человек
 * считал сам. Теперь он написан словами под полосой.
 */
import React from "react";
import { Text, View } from "react-native";
import type { ShopLight } from "../../api";
import { useT } from "../../i18n";
import type { ShopDebt } from "../../lib/my-debts";
import { plural } from "../../lib/plural";
import { dots } from "../../lib/text";
import { formatAmount } from "../../store/branding";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Spacing } from "../../theme";
import { Plate, PlateBar, PlatePill, PlateWell } from "../home/Plate";
import { usePlateText } from "../home/plate-text";
import { Money } from "../kit/Money";

/** Кусок строки, который не рвётся пополам: «отсрочка 7» — «дней». */
const solid = (text: string) => text.replace(/ /g, "\u00A0");

export function DebtPlate({ debt, light, mine, onCollect }: {
  debt: number;
  /** Просрочка и лимит. Нет — не ответил сервер или роли они не нужны. */
  light?: ShopLight | null;
  /** Часть долга по своим заказам — у агента. */
  mine?: ShopDebt | null;
  onCollect?: () => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const { small, big } = usePlateText();
  const limit = light?.creditLimit ?? null;
  const over = limit !== null && debt > limit;
  const overdue = light && light.overdue > 0 ? light : null;
  const inHand = mine?.inHand ?? 0;
  const days = (n: number) => t(`${n} ${plural(n, "день", "дня", "дней")}`, `${n} kun`);

  const terms = !light ? null : dots(
    limit === null ? t("Без лимита", "Limitsiz") : solid(t("Лимит", "Limit") + " " + formatAmount(limit)),
    limit === null ? null : solid(over ? t("сверх него", "undan ortiq") + " " + formatAmount(debt - limit) : t("свободно", "bo'sh") + " " + formatAmount(limit - debt)),
    light.graceDays > 0 ? solid(t("отсрочка", "muhlat") + " " + days(light.graceDays)) : null,
  );

  return (
    <View testID="shop-debt">
      <Plate wells={mine ? <>
        <PlateWell testID="shop-collect" label={t("По вашим заказам", "Sizning ulushingiz")} value={formatAmount(mine.remaining)} onPress={onCollect} />
        {inHand > 0 ? <PlateWell label={t("Взято, ждёт кассы", "Kassani kutmoqda")} value={formatAmount(inHand)} /> : null}
      </> : undefined}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Spacing.sm, minHeight: 24 }}>
          <Text numberOfLines={1} style={[small, { flexShrink: 1 }]}>{t("Долг магазина", "Do'kon qarzi")}</Text>
          {overdue ? <PlatePill tone="danger" label={t("просрочено", "muddati o'tgan") + " " + days(overdue.oldestOverdueDays)} /> : over ? <PlatePill tone="danger" label={t("сверх лимита", "limitdan ortiq")} /> : null}
        </View>
        {debt > 0
          ? <Money value={debt} size={33} color={isDark ? colors.status.dangerInk : colors.hero.ink} unitColor={colors.hero.inkSoft} />
          : <Text style={[big, isDark && { color: colors.status.successInk }]}>{t("Долга нет", "Qarz yo'q")}</Text>}
        {limit !== null && limit > 0 ? <View style={{ marginTop: 8, marginBottom: 7 }}><PlateBar height={6} share={debt / limit} color={over ? (isDark ? colors.status.danger : colors.hero.ink) : undefined} /></View> : null}
        {terms ? <Text testID="shop-terms" style={small}>{terms}</Text> : null}
      </Plate>
    </View>
  );
}
