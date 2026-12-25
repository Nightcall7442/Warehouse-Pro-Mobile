/**
 * Отмечено, но сервер ещё не знает или отказал.
 *
 * Обычных кнопок нет: вторая отметка по тому же заказу до отправки первой ушла
 * бы за ней следом. А исчезать строке нельзя — курьер не знал бы, приняли его
 * отметку или потеряли.
 */
import React from "react";
import { View } from "react-native";
import { useT } from "../../i18n";
import { ask } from "../../lib/ask";
import type { RouteItem } from "../../lib/route-rows";
import { dots } from "../../lib/text";
import { sendNote } from "../../lib/unsent";
import { deliveryActionWord, useOfflineStore } from "../../store/offline";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { GroupedCell, IconTile, Row } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";

export const MarkedCell = React.memo(function MarkedCell({ item: { stop: { order, mark }, first, last } }: { item: Extract<RouteItem, { type: "marked" }> }) {
  const t = useT();
  const colors = useThemeColors();
  const retry = useOfflineStore(s => s.retryDeliveryAction);
  const discard = useOfflineStore(s => s.discardDeliveryAction);
  const note = sendNote(mark);
  const askDiscard = () => ask(
    t("Убрать отметку?", "Belgi olib tashlansinmi?"),
    t(`Заказ ${order.orderNumber} вернётся в список, отметку придётся поставить заново.`, `Buyurtma ${order.orderNumber} ro'yxatga qaytadi, belgini qaytadan qo'yish kerak bo'ladi.`),
    [
      { text: t("Отмена", "Bekor"), style: "cancel" },
      { text: t("Убрать", "Olib tashlash"), style: "destructive", onPress: () => { void discard(mark.id); } },
    ],
  );
  return (
    <GroupedCell first={first} last={last}>
      <Row
        testID={`marked-${order.id}`} lead={<IconTile icon={note.refused ? "alert-circle" : "clock"} tone={note.refused ? "red" : "amber"} />}
        title={order.shopName ?? order.orderNumber} titleLines={2} subtitle={dots(deliveryActionWord(mark.action), order.orderNumber)}
        note={{ text: note.refused ? t("Сервер отклонил: ", "Server rad etdi: ") + note.text : t("Записано на телефоне. ", "Telefonga yozildi. ") + note.text, color: note.refused ? colors.status.dangerInk : colors.text.secondary, lines: 6, wide: true }}
        below={note.droppable ? (
          <View style={{ flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.sm }}>
            <MiniButton grow icon="refresh-cw" label={t("Повторить", "Qayta urinish")} onPress={() => { void retry(mark.id); }} />
            <MiniButton grow tone="quiet" label={t("Убрать", "Olib tashlash")} onPress={askDiscard} />
          </View>
        ) : undefined}
      />
    </GroupedCell>
  );
});
