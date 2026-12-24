/** Части экрана сдачи: состав, исход, оплата и возврат. */
import React from "react";
import { Text, TextInput, TouchableOpacity, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useT } from "../../i18n";
import { qty } from "../../lib/format";
import { parseAmount } from "../../lib/order-money";
import { paymentMethodLabel } from "../../lib/order-status";
import { plural } from "../../lib/plural";
import { unitShort } from "../../lib/units";
import type { Handover } from "../../hooks/useHandover";
import { formatMoney } from "../../store/branding";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { PressableScale } from "../Animated";
import { outcomeColor, outcomeLabel, useFieldStyle, type Outcome, type PayWay } from "./handover";

const OUTCOMES: { value: Outcome; icon: keyof typeof Feather.glyphMap }[] = [
  { value: "paid", icon: "check-circle" },
  { value: "partial_paid", icon: "clock" },
  { value: "returned", icon: "rotate-ccw" },
  { value: "partial_returned", icon: "package" },
];

/** Коды уходят на сервер; подпись — на языке телефона. */
const reasons = (t: ReturnType<typeof useT>) => [
  { value: "changed_mind", label: t("Передумал", "Fikridan qaytdi") },
  { value: "no_space", label: t("Не влезло в машину", "Mashinaga sig'madi") },
  { value: "damaged", label: t("Товар испорчен", "Tovar buzilgan") },
  { value: "wrong_item", label: t("Не тот товар", "Boshqa tovar") },
  { value: "wrong_client", label: t("Клиент не тот", "Boshqa mijoz") },
  { value: "other", label: t("Свой вариант", "Boshqa sabab") },
];

export function HandoverCard({ title, children, testID }: { title?: string; children: React.ReactNode; testID?: string }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  return (
    <View testID={testID} style={{ marginHorizontal: 16, marginBottom: 12, padding: Spacing.lg, backgroundColor: colors.bg.card, borderRadius: Radii.xl, ...soft(isDark).raised }}>
      {title ? <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, color: colors.text.primary, marginBottom: 12 }}>{title}</Text> : null}
      {children}
    </View>
  );
}

export function FieldLabel({ children }: { children: React.ReactNode }) {
  const colors = useThemeColors();
  return <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.primary, marginBottom: 4 }}>{children}</Text>;
}

/** Выбранное «выступает», остальное «утоплено»: состояние видно и без цвета. */
function Choice({ on, label, onPress, children, style }: { on: boolean; label: string; onPress: () => void; children: React.ReactNode; style: object }) {
  const isDark = useThemeStore(s => s.isDark);
  return (
    <PressableScale
      onPress={onPress} haptic="selection" accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: on }}
      style={[style, on ? soft(isDark).raisedSm : soft(isDark).inset]}
    >
      {children}
    </PressableScale>
  );
}

/** Состав — всегда: курьер у двери с коробками сверяет, что именно везёт. */
export function ItemsCard({ order }: { order: Handover }) {
  const t = useT();
  const colors = useThemeColors();
  const n = order.items.length;
  return (
    <HandoverCard testID="deliver-items" title={t(`СОСТАВ · ${n} ${plural(n, "позиция", "позиции", "позиций")}`, `TARKIB · ${n} ta pozitsiya`)}>
      {order.items.map(item => (
        <View key={item.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border.subtle }}>
          <Text style={{ flex: 1, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.primary }} numberOfLines={2}>{item.productName}</Text>
          <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.sm, color: colors.text.primary }}>× {qty(item.quantity)} {unitShort(item.unit)}</Text>
        </View>
      ))}
    </HandoverCard>
  );
}

export function OutcomeCard({ value, onChange }: { value: Outcome; onChange: (value: Outcome) => void }) {
  const t = useT();
  const colors = useThemeColors();
  return (
    <HandoverCard title={t("РЕЗУЛЬТАТ ДОСТАВКИ", "YETKAZISH NATIJASI")}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {OUTCOMES.map(({ value: outcome, icon }) => {
          const on = value === outcome;
          const color = outcomeColor(colors, outcome);
          const label = outcomeLabel(t, outcome);
          return (
            <Choice key={outcome} on={on} label={label} onPress={() => onChange(outcome)} style={{
              flex: 1, minWidth: "45%", paddingVertical: Spacing.base, paddingHorizontal: Spacing.md, borderRadius: Radii.lg,
              backgroundColor: on ? `${color}15` : colors.bg.input, alignItems: "center",
            }}>
              <Feather name={icon} size={22} color={on ? color : colors.text.secondary} />
              <Text style={{ fontFamily: on ? Typography.fontBold : Typography.fontMedium, fontSize: Typography.size.sm, color: on ? color : colors.text.secondary, marginTop: 6, textAlign: "center" }}>{label}</Text>
            </Choice>
          );
        })}
      </View>
    </HandoverCard>
  );
}

function Sum({ label, value, tone }: { label: string; value: number; tone: "danger" | "success" }) {
  const colors = useThemeColors();
  const [bg, ink] = tone === "danger" ? [colors.status.dangerDim, colors.status.danger] : [colors.status.successDim, colors.status.success];
  return (
    <View style={{ padding: 10, borderRadius: Radii.md, backgroundColor: bg, marginBottom: 8 }}>
      <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: ink }}>{label}: {formatMoney(value)}</Text>
    </View>
  );
}

export function PaymentCard({ result, prepaid, owed, debt, paid, onPaid, way, onWay, asksDue, due, onDue, dueHint }: {
  result: Outcome;
  /** Заплачено раньше. */
  prepaid: number;
  /** Сколько взять сейчас. */
  owed: number;
  /** Останется в долгу при набранной сумме; NaN — сумма не читается. */
  debt: number;
  paid: string; onPaid: (value: string) => void;
  way: PayWay; onWay: (value: PayWay) => void;
  asksDue: boolean; due: string; onDue: (value: string) => void; dueHint: string;
}) {
  const t = useT();
  const colors = useThemeColors();
  const field = useFieldStyle();
  return (
    <HandoverCard title={t("ОПЛАТА", "TO'LOV")}>
      {prepaid > 0 && (
        <Text testID="deliver-prepaid" style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.secondary, marginBottom: 8 }}>
          {t("Уже оплачено раньше", "Avval to'langan")}: {formatMoney(prepaid)}
        </Text>
      )}
      {result === "paid" ? (
        <Sum tone="success" label={prepaid > 0 ? t("Осталось взять", "Olish kerak") : t("Сумма", "Summa")} value={owed} />
      ) : (
        <>
          <FieldLabel>
            {result === "partial_returned" ? t(`Оплата (за оставшееся ${formatMoney(owed)}):`, `To'lov (qolgan ${formatMoney(owed)} uchun):`) : t("Сумма оплаты:", "To'lov summasi:")}
          </FieldLabel>
          <TextInput
            testID="deliver-paid" accessibilityLabel={t("Сумма оплаты", "To'lov summasi")}
            value={paid} onChangeText={onPaid} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.text.muted}
            style={{ ...field, height: 48, fontFamily: Typography.fontBold, fontSize: Typography.size.xl, marginBottom: 8 }}
          />
          {debt > 0 && <Sum tone="danger" label={t("Долг", "Qarz")} value={debt} />}
        </>
      )}

      <View style={{ flexDirection: "row", gap: 8, marginBottom: 8 }}>
        {(["cash", "card", "transfer"] as const).map(m => {
          const on = way === m;
          return (
            <Choice key={m} on={on} label={paymentMethodLabel(m)} onPress={() => onWay(m)} style={{
              flex: 1, minHeight: 44, paddingVertical: Spacing.sm + 2, borderRadius: Radii.md, backgroundColor: on ? colors.brand.primaryDim : colors.bg.input, alignItems: "center", justifyContent: "center",
            }}>
              <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: on ? colors.accent.primary : colors.text.secondary }}>{paymentMethodLabel(m)}</Text>
            </Choice>
          );
        })}
      </View>

      {asksDue && (
        <>
          <FieldLabel>{t("Когда обещал доплатить:", "Qachon to'lashga va'da berdi:")}</FieldLabel>
          <TextInput
            testID="deliver-due" accessibilityLabel={t("Когда обещал доплатить", "Qachon to'lashga va'da berdi")}
            value={due} onChangeText={onDue} placeholder={dueHint} placeholderTextColor={colors.text.muted}
            style={{ ...field, height: 44, fontFamily: Typography.fontRegular, fontSize: Typography.size.base, marginBottom: 8 }}
          />
        </>
      )}
    </HandoverCard>
  );
}

export function ReturnCard({ order, whole, reason, onReason, returned, onType, onStep }: {
  order: Handover;
  /** Вернули всё: количества спрашивать незачем. */
  whole: boolean;
  reason: string; onReason: (value: string) => void;
  /** Сколько вернули — как набрано, по позиции. */
  returned: Readonly<Record<number, string>>;
  onType: (itemId: number, max: number, value: string) => void;
  onStep: (itemId: number, max: number, step: number) => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const step = (item: Handover["items"][number], by: 1 | -1) => (
    <TouchableOpacity
      onPress={() => onStep(item.id, Number(item.quantity), by)} hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
      accessibilityRole="button" accessibilityLabel={by > 0 ? t("Больше", "Ko'proq") : t("Меньше", "Kamroq")}
      style={{ width: 32, height: 32, borderRadius: Radii.md, backgroundColor: colors.bg.input, alignItems: "center", justifyContent: "center" }}
    >
      <Feather name={by > 0 ? "plus" : "minus"} size={14} color={colors.text.primary} />
    </TouchableOpacity>
  );
  return (
    <HandoverCard title={t("ВОЗВРАТ", "QAYTARISH")}>
      <FieldLabel>{t("Причина возврата:", "Qaytarish sababi:")}</FieldLabel>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
        {reasons(t).map(r => {
          const on = reason === r.value;
          return (
            <Choice key={r.value} on={on} label={r.label} onPress={() => onReason(r.value)} style={{
              minHeight: 40, justifyContent: "center", paddingHorizontal: Spacing.md, borderRadius: Radii.lg, backgroundColor: on ? colors.brand.primaryDim : colors.bg.input,
            }}>
              <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: on ? colors.accent.primary : colors.text.secondary }}>{r.label}</Text>
            </Choice>
          );
        })}
      </View>
      {!whole && (
        <>
          <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.primary, marginVertical: 8 }}>{t("Возвращённое количество:", "Qaytarilgan miqdor:")}</Text>
          {order.items.map(item => (
            <View key={item.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border.subtle }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.primary }} numberOfLines={2}>{item.productName}</Text>
                <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.text.muted, marginTop: 2 }}>
                  {t("Заказано", "Buyurtilgan")}: {qty(item.quantity)} {unitShort(item.unit)}
                </Text>
              </View>
              {step(item, -1)}
              <TextInput
                testID={`return-qty-${item.id}`} accessibilityLabel={t("Сколько вернули", "Qancha qaytarildi")}
                value={returned[item.id] ?? "0"} onChangeText={v => onType(item.id, Number(item.quantity), v)} selectTextOnFocus keyboardType="decimal-pad"
                style={{
                  width: 64, textAlign: "center", paddingVertical: 6, fontFamily: Typography.fontBold, fontSize: Typography.size.md,
                  color: parseAmount(returned[item.id]) > 0 ? colors.status.warning : colors.text.primary, backgroundColor: colors.bg.input, borderRadius: Radii.md, ...soft(isDark).insetSm,
                }}
              />
              {step(item, 1)}
            </View>
          ))}
        </>
      )}
    </HandoverCard>
  );
}
