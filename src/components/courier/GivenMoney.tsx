/** Сколько отдали и чем: вся сумма, сколько-то или ничего. Вопрос один — у двери магазина и у прилавка машины. */
import React from "react";
import type { PayWay } from "../../api";
import { useT } from "../../i18n";
import type { Given } from "../../lib/handover";
import { paymentMethodLabel } from "../../lib/order-status";
import { formatAmount, useCurrencySymbol } from "../../store/branding";
import { ChoiceTiles } from "../kit/ChoiceTiles";
import { InputField } from "../kit/InputField";
import { Segmented } from "../kit/Segmented";
import { OnBackdrop } from "../kit/tone";

const WAYS: readonly PayWay[] = ["cash", "card", "transfer"];

export function GivenMoney({ owed, given, sum, way, sumProblem, tag, onChange }: {
  /** Сколько взять; null — ещё считают. */
  owed: number | null;
  /** null — ещё не сказано. */
  given: Given | null; sum: string; way: PayWay;
  sumProblem: string | null;
  /** Начало меток поля и способа: «deliver», «van-sale». */
  tag: string;
  onChange: (change: { given?: Given; sum?: string; way?: PayWay }) => void;
}) {
  const t = useT();
  const currency = useCurrencySymbol();
  return (
    <OnBackdrop value>
      <ChoiceTiles<Given>
        testID="given" label={t("Сколько отдали", "Qancha berishdi")} value={given} onChange={next => onChange({ given: next })}
        items={[
          { key: "full", icon: "check-circle", label: t("Вся сумма", "Hammasi"), note: owed === null ? "…" : formatAmount(owed) },
          { key: "other", icon: "edit-3", label: t("Другая сумма", "Boshqa summa"), note: t("часть", "bir qismi") },
          { key: "none", icon: "clock", label: t("Без денег", "Pulsiz"), note: t("в долг", "qarzga") },
        ]}
      />
      {given === "other" ? (
        <InputField testID={`${tag}-sum`} label={t("Сколько отдали", "Qancha berishdi")} value={sum} onChange={next => onChange({ sum: next })} unit={currency} keyboardType="decimal-pad" placeholder="0" autoFocus={!sum} error={sumProblem} />
      ) : null}
      {given === "full" || given === "other" ? (
        <Segmented<PayWay> testID={`${tag}-way`} label={t("Чем отдали", "Nima bilan berishdi")} value={way} onChange={next => onChange({ way: next })}
          items={WAYS.map(key => ({ key, label: paymentMethodLabel(key) }))} />
      ) : null}
    </OnBackdrop>
  );
}
