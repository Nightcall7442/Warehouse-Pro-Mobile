/**
 * «Да» или «нет» по заказу, который ждёт офиса.
 *
 * Заказ удержан: скидка выше порога или у магазина просрочен долг. «Да» —
 * заказ становится новым и уходит в работу, «нет» — отменяется, товар
 * освобождается. Отдельной ручки у сервера нет: решение и есть смена статуса.
 */
import { Alert } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { setOrderStatus } from "../api";
import { useT } from "../i18n";
import { errorText } from "../lib/error-text";
import { haptic } from "../lib/haptics";
import { ORDER_FIGURES } from "../lib/stale-keys";
import { notify } from "../store/toast";

export function useOrderDecision(order: { id: number; orderNumber: string; shopName?: string | null }) {
  const t = useT();
  const client = useQueryClient();
  const { mutate, isPending, isSuccess, variables } = useMutation({
    mutationFn: (yes: boolean) => setOrderStatus(order.id, yes ? "new" : "cancelled"),
    onSuccess: (_, yes) => {
      haptic("success");
      notify.success(yes ? t("Заказ подтверждён и ушёл в работу", "Buyurtma tasdiqlandi va ishga ketdi") : t("Заказ отклонён", "Buyurtma rad etildi"));
      for (const queryKey of ORDER_FIGURES) void client.invalidateQueries({ queryKey });
      void client.invalidateQueries({ queryKey: ["order", String(order.id)] });
    },
    onError: e => { haptic("error"); notify.error(errorText(e)); },
  });

  const decline = () => Alert.alert(
    t("Отклонить заказ?", "Buyurtma rad etilsinmi?"),
    [order.shopName, order.orderNumber].filter(Boolean).join(" · "),
    [
      { text: t("Нет", "Yo'q"), style: "cancel" },
      { text: t("Да, отклонить", "Ha, rad etish"), style: "destructive", onPress: () => mutate(false) },
    ],
  );
  return {
    approve: () => mutate(true),
    decline,
    /** Какой ответ сейчас отправляется. */
    sending: isPending ? (variables ? "yes" : "no") : null,
    /** Решение принято, а список ещё не перечитан. */
    decided: isSuccess ? (variables ? "yes" : "no") : null,
  } as const;
}
