/** Решение офиса на странице заказа: под причиной, почему он стоит. */
import React from "react";
import { View } from "react-native";
import { useOrderDecision } from "../../hooks/useOrderDecision";
import { useT } from "../../i18n";
import { Spacing } from "../../theme";
import { MiniButton } from "../kit/MiniButton";
import { OnBackdrop } from "../kit/tone";

export function HoldDecision({ order }: { order: { id: number; orderNumber: string; shopName?: string | null } }) {
  const t = useT();
  const { approve, decline, sending } = useOrderDecision(order);
  return (
    <OnBackdrop value><View style={{ flexDirection: "row", gap: Spacing.md }}>
      <MiniButton grow height={48} tone="solid" icon="check" label={t("Подтвердить", "Tasdiqlash")} onPress={approve} busy={sending === "yes"} disabled={sending !== null} testID="order-approve" />
      <MiniButton grow height={48} tone="quiet" icon="x" label={t("Отклонить", "Rad etish")} onPress={decline} busy={sending === "no"} disabled={sending !== null} testID="order-decline" />
    </View></OnBackdrop>
  );
}
