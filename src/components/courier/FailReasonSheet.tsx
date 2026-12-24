import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";
import type { Delivery } from "../../api";
import { useT } from "../../i18n";
import { FAIL_REASONS, FAIL_REASON_MAX, failReason, failReasonLabel } from "../../lib/courier-route";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { Sheet } from "../kit/Sheet";
import { Button } from "../ui";

/**
 * Почему не довезли.
 *
 * Без причины отметка не ставится: оператор видел голое «не доставлено» и звонил
 * курьеру спросить, что случилось.
 */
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

  const chip = (value: string, label: string) => {
    const on = choice === value;
    return (
      <PressableScale
        key={value} haptic="selection" onPress={() => setChoice(value)}
        accessibilityRole="radio" accessibilityState={{ checked: on }}
        style={{ paddingHorizontal: 14, height: 44, borderRadius: Radii.lg, justifyContent: "center", backgroundColor: on ? colors.brand.primaryDim : colors.bg.input }}
      >
        <Text style={{ fontFamily: on ? Typography.fontBold : Typography.fontMedium, fontSize: Typography.size.sm, color: on ? colors.accent.primary : colors.text.secondary }}>{label}</Text>
      </PressableScale>
    );
  };

  return (
    <Sheet
      visible={order !== null} onClose={onCancel} testID="fail-reason"
      title={t("Почему не доставлено?", "Nega yetkazilmadi?")}
      subtitle={shown ? `${shown.orderNumber} → ${shown.shopName ?? ""}` : undefined}
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button variant="secondary" onPress={onCancel} style={{ flex: 1 }}>{t("Отмена", "Bekor")}</Button>
          <Button variant="danger" icon="x-circle" onPress={() => { if (order && reason) onConfirm(order, reason); }} disabled={!reason} style={{ flex: 1 }}>{t("Не доставлено", "Yetkazilmadi")}</Button>
        </View>
      }
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {FAIL_REASONS.map(r => chip(r, failReasonLabel(r)))}
        {chip("other", t("Другое", "Boshqa"))}
      </View>
      {choice === "other" && (
        <TextInput
          value={other} onChangeText={setOther} autoFocus maxLength={FAIL_REASON_MAX}
          placeholder={t("Что случилось", "Nima bo'ldi")} placeholderTextColor={colors.text.muted}
          style={{ marginTop: Spacing.md, backgroundColor: colors.bg.input, borderRadius: Radii.md, paddingHorizontal: 12, paddingVertical: 12, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, color: colors.text.primary }}
        />
      )}
    </Sheet>
  );
}
