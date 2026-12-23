/** Из чего сложилась прибыль — строками, как её считают на бумаге. */
import React from "react";
import { View } from "react-native";
import type { PnlPeriod } from "../../api";
import { useT } from "../../i18n";
import { minus } from "../../lib/minus";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { Group, SectionHead } from "../kit/Group";
import { SumLine } from "./SumLine";

export function ProfitParts({ now: p }: { now: PnlPeriod }) {
  const t = useT();
  const colors = useThemeColors();
  const other = p.operatingExpenses - p.payrollExpenses - p.purchaseExpenses;
  return (
    <View>
      <SectionHead title={t("Из чего сложилось", "Nimadan tashkil topgan")} />
      <Group>
        <View style={{ paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}>
          <SumLine label={t("Выручка", "Tushum")} value={formatMoney(p.revenue)} note={p.discount > 0 ? t(`скидок дали ${formatMoney(p.discount)}`, `chegirma ${formatMoney(p.discount)}`) : undefined} />
          <SumLine label={t("Себестоимость", "Tannarx")} value={minus(p.cogs)} />
          <SumLine total label={t("Валовая прибыль", "Yalpi foyda")} value={formatMoney(p.grossProfit)} note={p.revenue > 0 ? t(`${Math.round(p.grossMarginPct)}% от выручки`, `tushumdan ${Math.round(p.grossMarginPct)}%`) : undefined} />
          <SumLine label={t("Выданные зарплаты", "Qo'lga berilgan ish haqi")} value={minus(p.payrollExpenses)} />
          <SumLine label={t("Расходы на приходы", "Kirim xarajatlari")} note={t("доставка, растаможка", "yetkazish, bojxona")} value={minus(p.purchaseExpenses)} />
          {other > 0 ? <SumLine label={t("Прочие расходы", "Boshqa xarajatlar")} value={minus(other)} /> : null}
          <SumLine total label={p.netProfit >= 0 ? t("Чистая прибыль", "Toza foyda") : t("Убыток", "Zarar")} value={formatMoney(Math.abs(p.netProfit))} color={p.netProfit >= 0 ? colors.status.successInk : colors.status.dangerInk} />
        </View>
      </Group>
    </View>
  );
}
