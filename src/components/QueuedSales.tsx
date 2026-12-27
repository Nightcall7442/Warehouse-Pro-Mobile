/** Продажи с машины, ещё не ушедшие с телефона: на странице машины и в «Не отправлено». */
import React from "react";
import { View } from "react-native";
import { useToday } from "../hooks/useToday";
import { useLang, useT } from "../i18n";
import { confirmDiscard } from "../lib/confirm-discard";
import { whenAt } from "../lib/dates";
import { plural } from "../lib/plural";
import { dots } from "../lib/text";
import { sendNote } from "../lib/unsent";
import { formatMoney } from "../store/branding";
import { useThemeColors } from "../store/theme";
import { useMyQueuedSales, useVanQueue } from "../store/van-queue";
import { Spacing } from "../theme";
import { Group, IconTile, Row, SectionHead } from "./kit/Group";
import { MiniButton } from "./kit/MiniButton";

export function QueuedSales({ vanId }: { vanId?: number }) {
  const t = useT();
  const lang = useLang();
  const today = useToday();
  const colors = useThemeColors();
  const sales = useMyQueuedSales(vanId);
  const { retry, remove } = useVanQueue.getState();
  if (sales.length === 0) return null;

  return (
    <View>
      <SectionHead title={vanId == null ? t("Продажи с машины", "Mashinadan sotuvlar") : t("Не отправлено", "Yuborilmagan")} count={String(sales.length)} />
      <Group>{sales.map(s => {
        const note = sendNote(s);
        const n = s.items.length;
        const why = note.text.replace(/\.$/, "");
        return (
          <Row
            key={s.id} title={s.shop.name} value={formatMoney(s.total)}
            subtitle={dots(whenAt(s.createdAt, lang, today), t(`${n} ${plural(n, "товар", "товара", "товаров")}`, `${n} xil tovar`))}
            lead={<IconTile icon={note.refused ? "alert-circle" : "truck"} tone={note.refused ? "red" : "amber"} />}
            note={{
              text: note.refused ? t(`${why}. Если товар отдан — сообщите в офис.`, `${why}. Tovar berilgan bo'lsa — ofisga xabar bering.`) : note.text,
              color: note.refused ? colors.status.dangerInk : colors.status.warningInk, lines: 5, wide: note.refused,
            }}
            below={note.refused || note.droppable ? (
              <View style={{ flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.sm }}>
                {note.refused ? <MiniButton grow icon="refresh-cw" label={t("Повторить", "Takrorlash")} onPress={() => { void retry(s.id); }} /> : null}
                {note.droppable ? <MiniButton grow tone="quiet" style={{ flexGrow: 1.5 }} label={t("Удалить из очереди", "Navbatdan o'chirish")} onPress={() => confirmDiscard(t(`Продажа · ${s.shop.name}`, `Sotuv · ${s.shop.name}`), () => { void remove(s.id); })} /> : null}
              </View>
            ) : undefined}
          />
        );
      })}</Group>
    </View>
  );
}
