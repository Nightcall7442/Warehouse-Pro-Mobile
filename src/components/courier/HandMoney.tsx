/** Что с деньгами: вся сумма, сколько-то или ничего; чем отдали и когда обещали остальное. */
import React, { useMemo } from "react";
import { Text, View, type TextStyle } from "react-native";
import type { HandoverState } from "../../hooks/useHandoverForm";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { agreedOnDebt, dueChoices, type Handover } from "../../lib/handover";
import { plural } from "../../lib/plural";
import { formatAmount } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { ChipWrap } from "../kit/ChipWrap";
import { SectionHead } from "../kit/Group";
import { OnBackdrop } from "../kit/tone";
import { GivenMoney } from "./GivenMoney";
import { Paid } from "./HandGoods";

export function HandMoney({ order, hand }: { order: Handover; hand: HandoverState }) {
  const { form, set, summary } = hand;
  const { owed, prepaid, debt, cash, refused, sumProblem } = summary;
  const t = useT();
  const colors = useThemeColors();
  // Возврат целиком: денег не берут, говорить не о чем.
  if (refused) return null;
  const small: TextStyle = { marginLeft: Spacing.xs, fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, fontVariant: ["tabular-nums"] };
  const before = prepaid > 0 ? t(`Всего ${formatAmount(owed + prepaid)}, оплачено раньше ${formatAmount(prepaid)}`, `Jami ${formatAmount(owed + prepaid)}, avval to'langan ${formatAmount(prepaid)}`) : null;
  // Срок спрашивают, когда ясно, что остаток будет: пока сумму не набрали, долг — весь заказ.
  const asksDue = debt > 0 && (form.given === "none" || cash > 0);
  return (
    <View>
      <SectionHead title={t("Деньги", "Pul")} />
      {owed <= 0 ? <Paid text={t("Оплачен — денег не брать", "To'langan — pul olinmaydi")} /> : (
        <View style={{ gap: Spacing.md }}>
          {before ? <Text testID="deliver-prepaid" style={small}>{before}</Text> : null}
          {agreedOnDebt(order) ? <Text testID="deliver-agreed" style={small}>{t("Договорились в долг", "Qarzga kelishilgan")}</Text> : null}
          <GivenMoney tag="deliver" owed={owed} given={form.given} sum={form.sum} way={form.way} sumProblem={sumProblem} onChange={set} />
          {asksDue ? <Due order={order} value={form.due} onChange={due => set({ due })} /> : null}
        </View>
      )}
    </View>
  );
}

function Due({ order, value, onChange }: { order: Handover; value: string | null; onChange: (day: string | null) => void }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const today = useToday();
  const days = useMemo(() => dueChoices(order.graceDays, today, lang).map(d => ({ key: d.date, label: d.label })), [order.graceDays, today, lang]);
  const n = order.graceDays;
  return (
    <OnBackdrop value><View style={{ marginTop: Spacing.xs }}>
      <Text style={{ marginBottom: Spacing.sm, marginLeft: Spacing.xs, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary }}>{t("Когда отдадут остаток", "Qolganini qachon berishadi")}</Text>
      <ChipWrap testID="deliver-due" label={t("Когда отдадут остаток", "Qolganini qachon berishadi")} value={value} onChange={onChange} items={days} />
      {n === undefined ? null : <Text style={{ marginTop: Spacing.sm, marginLeft: Spacing.xs, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.tertiary }}>{t(`Отсрочка магазина — ${n} ${plural(n, "день", "дня", "дней")}. Дольше может назначить офис.`, `Do'kon muhlati — ${n} kun. Uzoqroq muddatni ofis belgilaydi.`)}</Text>}
    </View></OnBackdrop>
  );
}
