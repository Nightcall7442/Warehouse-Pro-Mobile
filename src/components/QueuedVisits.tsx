/** Визиты и отчёты, ещё не ушедшие с телефона. На «Плане» видны только сегодняшние, а отказ мог прийти и за вчера. */
import React from "react";
import { View } from "react-native";
import { useToday } from "../hooks/useToday";
import { useLang, useT } from "../i18n";
import { confirmDiscard } from "../lib/confirm-discard";
import { whenAt } from "../lib/dates";
import { dots } from "../lib/text";
import { isHere } from "../lib/queue-owner";
import { sendNote } from "../lib/unsent";
import { useAuthStore } from "../store/auth";
import { useThemeColors } from "../store/theme";
import { useVisitQueue, type VisitAction } from "../store/visit-queue";
import { Spacing } from "../theme";
import { Group, IconTile, Row, SectionHead } from "./kit/Group";
import { MiniButton } from "./kit/MiniButton";

export function QueuedVisits() {
  const t = useT();
  const lang = useLang();
  const today = useToday();
  const colors = useThemeColors();
  const userId = useAuthStore(s => s.user?.id);
  const visits = useVisitQueue(s => s.actions).filter(a => isHere(a, userId));
  const { retry, remove } = useVisitQueue.getState();
  if (visits.length === 0) return null;

  const what = (a: VisitAction) => (
    a.report ? t("Отчёт о визите", "Tashrif hisoboti")
      : a.status === "skipped" ? t("Отложен", "Keyinga qoldirildi")
      : a.status === "planned" ? t("Возвращён в план", "Rejaga qaytarildi")
      : a.photoUri || a.photoUrl ? t("Посещён, с фото", "Tashrif buyurildi, rasm bilan") : t("Посещён", "Tashrif buyurildi"));

  return (
    <View>
      <SectionHead title={t("Визиты", "Tashriflar")} count={String(visits.length)} />
      <Group>{visits.map(a => {
        const note = sendNote(a);
        const name = a.shopName ?? t(`Визит №${a.planId}`, `${a.planId}-tashrif`);
        return (
          <Row
            key={a.id} title={name} subtitle={dots(what(a), whenAt(a.createdAt, lang, today))}
            lead={<IconTile icon={note.refused ? "alert-circle" : "map-pin"} tone={note.refused ? "red" : "amber"} />}
            note={{ text: note.text, color: note.refused ? colors.status.dangerInk : colors.status.warningInk, lines: 5, wide: note.refused }}
            below={note.refused || note.droppable ? (
              <View style={{ flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.sm }}>
                {note.refused ? <MiniButton grow icon="refresh-cw" label={t("Повторить", "Takrorlash")} onPress={() => { void retry(a.id); }} /> : null}
                {note.droppable ? <MiniButton grow tone="quiet" style={{ flexGrow: 1.5 }} label={t("Удалить из очереди", "Navbatdan o'chirish")} onPress={() => confirmDiscard(`${what(a)} · ${name}`, () => { void remove(a.id); })} /> : null}
              </View>
            ) : undefined}
          />
        );
      })}</Group>
    </View>
  );
}
