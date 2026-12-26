/** Собранные долги, ещё не ушедшие с телефона: на «Моих долгах» и в «Не отправлено». */
import React from "react";
import { View } from "react-native";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { confirmDiscard } from "../../lib/confirm-discard";
import { whenAt } from "../../lib/dates";
import { paymentMethodLabel } from "../../lib/order-status";
import { dots } from "../../lib/text";
import { sendNote } from "../../lib/unsent";
import { formatMoney } from "../../store/branding";
import { useDebtQueue, useMyQueuedPayments } from "../../store/debt-queue";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { Group, IconTile, Row, SectionHead } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";

export function QueuedPayments({ title }: { title?: string }) {
  const t = useT();
  const lang = useLang();
  const today = useToday();
  const colors = useThemeColors();
  const payments = useMyQueuedPayments();
  const { retry, remove } = useDebtQueue.getState();
  if (payments.length === 0) return null;

  return (
    <View>
      <SectionHead title={title ?? t("Собранные долги", "Yig'ilgan qarzlar")} count={String(payments.length)} />
      <Group testID="queued-payments">{payments.map(p => {
        const note = sendNote(p);
        const why = note.text.replace(/\.$/, "");
        return (
          <Row
            key={p.id} title={p.shop.name} value={formatMoney(p.amount)}
            subtitle={dots(p.order.number, paymentMethodLabel(p.method), whenAt(p.createdAt, lang, today))}
            lead={<IconTile icon={note.refused ? "alert-circle" : "dollar-sign"} tone={note.refused ? "red" : "amber"} />}
            note={{
              text: note.refused ? t(`${why}. Если деньги взяты — сообщите в офис.`, `${why}. Pul olingan bo'lsa — ofisga xabar bering.`) : note.text,
              color: note.refused ? colors.status.dangerInk : colors.status.warningInk, lines: 5, wide: note.refused,
            }}
            below={note.refused || note.droppable ? (
              <View style={{ flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.sm }}>
                {note.refused ? <MiniButton grow icon="refresh-cw" label={t("Повторить", "Takrorlash")} onPress={() => { void retry(p.id); }} /> : null}
                {note.droppable ? <MiniButton grow tone="quiet" style={{ flexGrow: 1.5 }} label={t("Удалить из очереди", "Navbatdan o'chirish")} onPress={() => confirmDiscard(t(`Оплата · ${p.shop.name}`, `To'lov · ${p.shop.name}`), () => { void remove(p.id); })} /> : null}
              </View>
            ) : undefined}
          />
        );
      })}</Group>
    </View>
  );
}
