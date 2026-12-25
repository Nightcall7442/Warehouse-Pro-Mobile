/**
 * Почему не довезли.
 *
 * Без причины отметка не ставится: оператор видел голое «не доставлено» и звонил
 * курьеру спросить, что случилось.
 */
import React, { useState } from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { Delivery } from "../../api";
import { useT } from "../../i18n";
import { FAIL_REASONS, FAIL_REASON_MAX, failReason, failReasonLabel } from "../../lib/courier-route";
import { afterKeyboard } from "../../lib/keyboard";
import { dots } from "../../lib/text";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { Group, IconTile, Row } from "../kit/Group";
import { InputField } from "../kit/InputField";
import { MiniButton } from "../kit/MiniButton";
import { Sheet } from "../kit/Sheet";
import type { Tone } from "../kit/tone";

const FACE: [React.ComponentProps<typeof IconTile>["icon"], Tone][] = [["lock", "coral"], ["credit-card", "amber"], ["user-x", "blue"]];
const CHOICES = [...FAIL_REASONS, "other"] as const;

export function FailReasonSheet({ order, onCancel, onConfirm }: {
  order: Delivery | null;
  onCancel: () => void;
  onConfirm: (order: Delivery, reason: string) => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const [choice, setChoice] = useState<string | null>(null);
  const [other, setOther] = useState("");
  // Шторка ещё уезжает, а заказа уже нет: заголовок держит последний.
  const [shown, setShown] = useState(order);
  if (order && order !== shown) {
    // Каждое открытие — с чистого листа: причина прошлой точки не наследуется.
    setShown(order);
    setChoice(null);
    setOther("");
  }
  const reason = failReason(choice, other);
  return (
    <Sheet
      visible={order !== null} onClose={onCancel} testID="fail-reason"
      title={t("Почему не доставлено?", "Nega yetkazilmadi?")} subtitle={shown ? dots(shown.orderNumber, shown.shopName) : undefined}
      footer={
        <View style={{ gap: Spacing.sm }}>
          {reason ? null : <Text testID="fail-hint" accessibilityLiveRegion="polite" style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, textAlign: "center" }}>{choice === "other" ? t("Напишите коротко, что случилось", "Nima bo'lganini qisqa yozing") : t("Выберите причину — её увидит офис", "Sababni tanlang — uni ofis ko'radi")}</Text>}
          <View style={{ flexDirection: "row" }}>
            <MiniButton grow height={50} tone="danger" icon="x-circle" label={t("Не доставлено", "Yetkazilmadi")} disabled={!reason} style={reason ? undefined : { opacity: 0.45 }} onPress={() => { if (order && reason) onConfirm(order, reason); }} testID="fail-confirm" />
          </View>
        </View>
      }
    >
      <View accessibilityRole="radiogroup" accessibilityLabel={t("Причина", "Sabab")}>
        <Group>
          {CHOICES.map((r, i) => {
            const on = choice === r;
            const [icon, tone] = FACE[i] ?? ["edit-3", "pink"];
            return (
              <Row
                key={r} testID={`fail-${i < FACE.length ? i : "other"}`} radio checked={on} onPress={() => afterKeyboard(() => setChoice(r))} lead={<IconTile icon={icon} tone={tone} size={34} />} title={r === "other" ? t("Другое", "Boshqa") : failReasonLabel(r)}
                side={<View style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.brand.primary : colors.bg.primary }}>{on ? <Feather name="check" size={15} color={colors.brand.ink} /> : null}</View>}
              />
            );
          })}
        </Group>
      </View>
      {choice === "other" ? (
        <View style={{ marginTop: Spacing.md }}>
          <InputField label={t("Что случилось", "Nima bo'ldi")} value={other} onChange={setOther} lines={2} autoFocus maxLength={FAIL_REASON_MAX} placeholder={t("Коротко: переезд, ремонт, нет хозяина…", "Qisqa: ko'chgan, ta'mir, egasi yo'q…")} testID="fail-text" />
        </View>
      ) : null}
    </Sheet>
  );
}
