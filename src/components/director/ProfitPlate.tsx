/** Заработали или нет: чистая прибыль месяца, рядом выручка и расходы. */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { Pnl } from "../../api";
import { useLang, useT } from "../../i18n";
import { money, moneyParts } from "../../lib/monthly-plan";
import { spanWords } from "../../lib/months";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Typography } from "../../theme";
import { usePlateText } from "../home/plate-text";
import { Plate, PlateWell } from "../home/Plate";
import { Money } from "../kit/Money";

export function ProfitPlate({ pnl }: { pnl: Pnl }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const { small } = usePlateText();
  const net = pnl.current.netProfit;
  const spent = pnl.current.cogs + pnl.current.operatingExpenses;
  const change = pnl.deltas.netProfit;
  const well = (label: string, n: number) => { const [value, unit] = moneyParts(n); return <PlateWell label={label} value={value} of={unit ? " " + unit : undefined} />; };
  return (
    <Plate wells={<>
      {well(t("Выручка", "Tushum"), pnl.current.revenue)}
      {well(t("Товар и расходы", "Tovar va xarajat"), spent)}
    </>}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 22 }}>
        <Text numberOfLines={1} style={[small, { flexShrink: 1 }]}>{net >= 0 ? t("Чистая прибыль", "Toza foyda") : t("Убыток", "Zarar")}</Text>
        {change !== null && change !== 0 ? <Change value={change} /> : null}
      </View>
      <Money value={Math.abs(net)} size={33} color={colors.hero.ink} unitColor={colors.hero.inkSoft} />
      <Text style={small}>{pnl.previous && pnl.prevPeriod
        ? pnl.previous.netProfit < 0
          ? t(`${spanWords(pnl.prevPeriod, lang)} был убыток ${money(-pnl.previous.netProfit)}`, `${spanWords(pnl.prevPeriod, lang)}: ${money(-pnl.previous.netProfit)} zarar edi`)
          : t(`${spanWords(pnl.prevPeriod, lang)} было ${money(pnl.previous.netProfit)}`, `${spanWords(pnl.prevPeriod, lang)}: ${money(pnl.previous.netProfit)} edi`)
        : t("сравнить не с чем: прошлого месяца в программе нет", "solishtirishga ma'lumot yo'q")}</Text>
    </Plate>
  );
}

function Change({ value }: { value: number }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const up = value > 0;
  // На бирюзовой плашке светлой темы зелёный и красный не читаются — там знак несёт стрелка.
  const ink = isDark ? (up ? colors.status.successInk : colors.status.dangerInk) : colors.hero.ink;
  return (
    <View testID="profit-change" style={{ flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radii.full, backgroundColor: isDark ? (up ? colors.status.successDim : colors.status.dangerDim) : "rgba(255,255,255,0.18)" }}>
      <Feather name={up ? "arrow-up" : "arrow-down"} size={12} color={ink} />
      <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: Typography.fontBold, fontSize: 12, lineHeight: 15, color: ink, fontVariant: ["tabular-nums"] }}>{Math.abs(value) >= 1000 ? ">999" : Math.round(Math.abs(value))}%</Text>
    </View>
  );
}
