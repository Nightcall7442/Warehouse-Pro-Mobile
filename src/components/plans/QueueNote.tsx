/** Строка под визитом: «ждёт отправки» или причина отказа с «Повторить» / «Убрать». */
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { useT } from "../../i18n";
import { useVisitQueue, type VisitAction } from "../../store/visit-queue";
import { confirmDiscard } from "../../lib/confirm-discard";
import { isRejected } from "../../lib/plan-queue";
import { sendNote } from "../../lib/unsent";
import { MiniButton } from "../kit/MiniButton";

export function QueueNote({ action }: { action: VisitAction }) {
  const t = useT();
  const colors = useThemeColors();
  const retry = useVisitQueue(s => s.retry);
  const remove = useVisitQueue(s => s.remove);
  if (!isRejected(action)) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md }}>
        <Feather name="upload-cloud" size={14} color={colors.status.infoInk} />
        <Text style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.status.infoInk }}>{action.status_ === "failed" ? sendNote(action).text : t("Отмечено · ждёт отправки", "Belgilandi · yuborishni kutmoqda")}</Text>
      </View>
    );
  }
  return (
    <View style={{ marginHorizontal: Spacing.lg, marginBottom: Spacing.md, padding: Spacing.md, gap: Spacing.sm, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: colors.status.dangerDim }}>
      <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.status.dangerInk }}>
        {t("Отметка отклонена: ", "Belgi rad etildi: ")}{action.error}
      </Text>
      <View style={{ flexDirection: "row", gap: Spacing.sm }}>
        <MiniButton grow icon="refresh-cw" label={t("Повторить", "Qayta")} onPress={() => { void retry(action.id); }} />
        <MiniButton grow tone="quiet" icon="x" label={t("Убрать", "Olib tashlash")} onPress={() => confirmDiscard(t("Отметка визита", "Tashrif belgisi"), () => { void remove(action.id); })} />
      </View>
    </View>
  );
}
