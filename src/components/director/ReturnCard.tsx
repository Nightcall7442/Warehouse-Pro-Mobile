/**
 * Возврат, который ждёт офиса.
 *
 * На рассмотрении — «Одобрить» или «Отклонить», одобренный — куда деть товар.
 * Проведение спрашивает ещё раз: оно двигает склад и долг магазина, и обратной
 * дороги у него нет. Правило то же, что на сайте.
 */
import React from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { setReturnStatus, type Return } from "../../api";
import { useLang, useT } from "../../i18n";
import { ask } from "../../lib/ask";
import { dayMonth, moment } from "../../lib/dates";
import { errorText } from "../../lib/error-text";
import { haptic } from "../../lib/haptics";
import { returnReason, returnState, spoiled } from "../../lib/return-words";
import { RETURN_FIGURES } from "../../lib/stale-keys";
import { dots } from "../../lib/text";
import { formatMoney } from "../../store/branding";
import { notify } from "../../store/toast";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { Row, StatePill } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";

type Step = { status: "approved" | "rejected" } | { status: "completed"; disposition: "restock" | "write_off" };
const keyOf = (s: Step) => (s.status === "completed" ? s.disposition : s.status);

export function ReturnCard({ item: r }: { item: Return }) {
  const router = useRouter();
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const client = useQueryClient();
  const { mutate, isPending, variables } = useMutation({
    mutationFn: (s: Step) => setReturnStatus(r.id, s.status, s.status === "completed" ? s.disposition : undefined),
    onSuccess: (_, s) => {
      haptic("success");
      notify.success(
        s.status === "completed"
          ? s.disposition === "restock" ? t("Товар вернулся на склад", "Tovar omborga qaytdi") : t("Товар списан", "Tovar hisobdan chiqarildi")
          : s.status === "approved" ? t("Возврат одобрен — примите товар", "Qaytarish tasdiqlandi — tovarni qabul qiling") : t("Возврат отклонён", "Qaytarish rad etildi"));
      for (const queryKey of RETURN_FIGURES) void client.invalidateQueries({ queryKey });
    },
    onError: e => { haptic("error"); notify.error(errorText(e)); },
  });

  const sure = (title: string, text: string, yes: string, step: Step) => ask(title, text, [
    { text: t("Нет", "Yo'q"), style: "cancel" },
    { text: yes, style: "destructive", onPress: () => mutate(step) },
  ]);
  const reject = () => sure(t("Отклонить возврат?", "Qaytarish rad etilsinmi?"), dots(r.shopName, formatMoney(r.totalAmount)), t("Да, отклонить", "Ha, rad etish"), { status: "rejected" });
  const restock = () => sure(t("Вернуть товар на склад?", "Tovar omborga qaytarilsinmi?"), t("Долг магазина уменьшится. Отменить это нельзя.", "Do'kon qarzi kamayadi. Buni bekor qilib bo'lmaydi."), t("На склад", "Omborga"), { status: "completed", disposition: "restock" });
  const writeOff = () => sure(t("Списать товар?", "Tovar hisobdan chiqarilsinmi?"), t("На склад он не попадёт, долг магазина уменьшится. Отменить это нельзя.", "Omborga tushmaydi, do'kon qarzi kamayadi. Buni bekor qilib bo'lmaydi."), t("Списать", "Hisobdan chiqarish"), { status: "completed", disposition: "write_off" });

  const at = moment(r.createdAt);
  const state = returnState(r.status, t);
  // Кнопки сами говорят, чего ждёт возврат; словом состояние — у решённых.
  const said = [r.createdByName, r.notes].filter(Boolean).join(": ");
  const waits = r.status === "pending" || r.status === "approved";
  const busy = isPending ? keyOf(variables) : null;
  const button = (key: string, tone: "brand" | "quiet", icon: "check" | "x" | "archive" | "trash-2", label: string, onPress: () => void) => (
    <MiniButton grow tone={tone} icon={icon} label={label} onPress={onPress} busy={busy === key} disabled={busy !== null} testID={`return-${key}-${r.id}`} />
  );
  return (
    <View testID={`return-${r.id}`}>
      <Row kicker={dots(r.returnNumber, at ? dayMonth(at, lang) : null)} title={r.shopName ?? r.returnNumber} value={formatMoney(r.totalAmount)}
        subtitle={returnReason(r.reason, t)}
        note={said ? { text: said, color: colors.text.secondary, lines: 3, wide: true } : undefined} side={waits ? undefined : <StatePill label={state.label} tone={state.tone} />}
        onPress={r.orderId ? () => router.push(`/order/${r.orderId}`) : undefined} />
      {waits ? (
        <View style={{ flexDirection: "row", gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.base }}>
          {r.status === "pending" ? <>
            {button("approved", "brand", "check", t("Одобрить", "Tasdiqlash"), () => mutate({ status: "approved" }))}
            {button("rejected", "quiet", "x", t("Отклонить", "Rad etish"), reject)}
          </> : <>
            {/* Выделено то, что сервер выбрал бы сам по причине возврата. */}
            {button("restock", spoiled(r.reason) ? "quiet" : "brand", "archive", t("На склад", "Omborga"), restock)}
            {button("write_off", spoiled(r.reason) ? "brand" : "quiet", "trash-2", t("Списать", "Hisobdan chiqarish"), writeOff)}
          </>}
        </View>
      ) : null}
    </View>
  );
}
