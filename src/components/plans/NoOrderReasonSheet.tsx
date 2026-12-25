/*
  «Почему без заказа?» — шторка при закрытии визита, в котором нет заказа.

  Агент жмёт «Готово» (с фото или без), а заказа этому магазину сегодня у
  него нет — визит не закрывается молча: одна из шести причин, для «Другое»
  — коротко словами. Без причины «Закрыть визит» не нажимается. Заказ был
  (getPlans → hasOrder) или ждёт связи в очереди — шторки нет вовсе
  (useNoOrderGate, lib/no-order-gate). Тот же вопрос, что в вебе (NoOrderReason.tsx, #155).

  Причина уходит тем же запросом, что отметка: без связи — тем же местом в
  очереди визитов (store/visit-queue, поле noOrder).
*/
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { useLang, useT } from "../../i18n";
import type { NoOrderChoice } from "../../api";
import { afterKeyboard } from "../../lib/keyboard";
import { NO_ORDER_NOTE_MAX, NO_ORDER_REASONS, noOrderInputError, noOrderReasonLabel, type NoOrderReason } from "../../lib/no-order-reason";
import { PressableRow } from "../Animated";
import { IconTile } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { Sheet } from "../kit/Sheet";
import type { Tone } from "../kit/tone";

const FACE: Record<NoOrderReason, [React.ComponentProps<typeof IconTile>["icon"], Tone]> = {
  closed: ["lock", "coral"],
  no_money: ["credit-card", "amber"],
  has_stock: ["package", "teal"],
  competitor: ["repeat", "indigo"],
  no_owner: ["user-x", "blue"],
  other: ["edit-3", "pink"],
};

export function NoOrderReasonSheet({ visible = true, shopName, onCancel, onConfirm, onOrder }: {
  visible?: boolean;
  shopName?: string | null;
  onCancel: () => void;
  onConfirm: (choice: NoOrderChoice) => void;
  onOrder?: () => void;
}) {
  const colors = useThemeColors();
  const t = useT();
  const lang = useLang();
  const [reason, setReason] = useState<NoOrderReason | null>(null);
  const [note, setNote] = useState("");

  const problem = reason ? noOrderInputError(reason, note) : null;
  const ready = reason !== null && problem === null;
  const hint = reason === null
    ? t("Выберите причину — без неё визит не закрыть", "Sababni tanlang — usiz tashrifni yopib bo'lmaydi")
    : problem === "note_required"
    ? t("Для «Другое» напишите коротко, что случилось", "«Boshqa» uchun nima bo'lganini qisqa yozing")
    : problem === "note_too_long"
    ? t(`Не длиннее ${NO_ORDER_NOTE_MAX} знаков`, `${NO_ORDER_NOTE_MAX} belgidan oshmasin`)
    : null;

  const submit = () => {
    if (!ready || !reason) return;
    onConfirm(reason === "other" ? { noOrderReason: reason, noOrderNote: note.trim() } : { noOrderReason: reason });
  };

  return (
    <Sheet
      visible={visible} onClose={onCancel} testID="no-order-sheet"
      title={t("Почему без заказа?", "Nega buyurtmasiz?")} subtitle={shopName ?? undefined}
      footer={
        <View style={{ gap: Spacing.sm }}>
          {hint ? <Text testID="no-order-hint" accessibilityLiveRegion="polite" style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, textAlign: "center" }}>{hint}</Text> : null}
          <View style={{ flexDirection: "row", gap: Spacing.sm }}>
            {onOrder ? <MiniButton grow height={50} tone="brand" label={t("Оформить заказ", "Buyurtma berish")} onPress={onOrder} /> : null}
            <MiniButton grow height={50} tone="solid" icon="check" label={t("Закрыть визит", "Tashrifni yopish")} onPress={submit} disabled={!ready} testID="no-order-confirm" />
          </View>
        </View>
      }
    >
      <View accessibilityRole="radiogroup" accessibilityLabel={t("Причина", "Sabab")} style={{ borderRadius: Radii.xl, borderCurve: "continuous", overflow: "hidden", backgroundColor: colors.bg.card }}>
        {NO_ORDER_REASONS.map((r, i) => {
          const on = reason === r;
          const [icon, tone] = FACE[r];
          return (
            <View key={r}>
              {i > 0 ? <View style={{ height: 1, marginLeft: Spacing.lg + 34 + Spacing.md, backgroundColor: colors.border.subtle }} /> : null}
              <PressableRow
                testID={`no-order-${r}`} haptic="selection" onPress={() => afterKeyboard(() => setReason(r))} accessibilityRole="radio" accessibilityState={{ checked: on }}
                style={{ minHeight: 54, flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, backgroundColor: on ? colors.brand.primaryDim : undefined }}
              >
                <IconTile icon={icon} tone={tone} size={34} />
                <Text style={{ flex: 1, fontFamily: on ? Typography.fontSemibold : Typography.fontMedium, fontSize: Typography.size.md, lineHeight: 21, color: colors.text.primary }}>{noOrderReasonLabel(r, lang)}</Text>
                <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.brand.primary : colors.bg.primary }}>
                  {on ? <Feather name="check" size={15} color={colors.brand.ink} /> : null}
                </View>
              </PressableRow>
            </View>
          );
        })}
      </View>
      {reason === "other" ? (
        <View style={{ marginTop: Spacing.md }}>
          <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.secondary, marginBottom: 6, marginLeft: Spacing.xs }}>{t("Что случилось", "Nima bo'ldi")}</Text>
          <TextInput
            testID="no-order-note" value={note} onChangeText={setNote} autoFocus multiline maxLength={NO_ORDER_NOTE_MAX + 50}
            placeholder={t("Коротко: ремонт, переезд, сменился владелец…", "Qisqa: ta'mir, ko'chish, egasi almashgan…")} placeholderTextColor={colors.text.tertiary}
            style={{ minHeight: 76, borderRadius: Radii.lg, borderCurve: "continuous", backgroundColor: colors.bg.card, color: colors.text.primary, paddingHorizontal: Spacing.base, paddingVertical: Spacing.md, fontFamily: Typography.fontRegular, fontSize: 16, lineHeight: 22, textAlignVertical: "top" }}
          />
        </View>
      ) : null}
    </Sheet>
  );
}
