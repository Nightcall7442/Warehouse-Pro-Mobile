/**
 * Возраст долга: какая часть свежая, какая висит. Он же — отбор: нажали на
 * срок — в списке те, чьи деньги в него попали.
 */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useLang, useT } from "../../i18n";
import { BUCKETS, type DebtPart, type DebtorTotals } from "../../lib/debtors";
import { money } from "../../lib/monthly-plan";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { Group, Row } from "../kit/Group";
import { useTone } from "../kit/tone";

export function AgeBar({ totals, value, onChange }: { totals: DebtorTotals; value: DebtPart | null; onChange: (part: DebtPart | null) => void }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const orange = useTone("orange");
  const ink = { d0_7: colors.status.success, d8_30: colors.status.warning, d31_60: orange, d60plus: colors.status.danger };
  const pick = (part: DebtPart) => onChange(value === part ? null : part);
  return (
    <Group testID="debt-ages">
      <View style={{ paddingHorizontal: Spacing.sm, paddingTop: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.sm }}>
        <View style={{ flexDirection: "row", gap: 2, height: 8, marginHorizontal: Spacing.sm }}>
          {BUCKETS.map(b => totals.buckets[b.key] > 0 ? (
            // Доля ниже двух процентов не видна вовсе — а она может быть самой старой.
            <View key={b.key} style={{ flexGrow: totals.buckets[b.key], flexBasis: 6, borderRadius: 4, backgroundColor: ink[b.key], opacity: value && value !== b.key ? 0.3 : 1 }} />
          ) : null)}
        </View>
        <View style={{ flexDirection: "row" }}>
          {BUCKETS.map(b => {
            const on = value === b.key, sum = totals.buckets[b.key], label = lang === "uz" ? b.uz : b.ru;
            return (
              <PressableScale key={b.key} onPress={() => pick(b.key)} disabled={sum <= 0 && !on} haptic="selection" testID={`debt-age-${b.key}`}
                accessibilityLabel={t(`Долг ${label}: ${formatMoney(sum)}`, `Qarz ${label}: ${formatMoney(sum)}`)} accessibilityState={{ selected: on }}
                style={{ flex: 1, minHeight: 58, justifyContent: "center", paddingHorizontal: 6, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: on ? colors.brand.primaryDim : undefined }}>
                <View style={{ width: 16, height: 4, borderRadius: 2, marginBottom: 5, backgroundColor: ink[b.key], opacity: sum > 0 ? 1 : 0.35 }} />
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.15} style={{ fontFamily: Typography.fontMedium, fontSize: 12, lineHeight: 16, color: colors.text.secondary }}>{label}</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.15} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.base, lineHeight: 20, color: sum > 0 ? colors.text.primary : colors.text.tertiary, fontVariant: ["tabular-nums"] }}>{sum > 0 ? money(sum) : "0"}</Text>
              </PressableScale>
            );
          })}
        </View>
      </View>
      {totals.unattributed > 0 ? (
        // Начислено руками, без заказа: состарить нечем, а присмотреть стоит.
        <Row title={t("Без заказа, начислено вручную", "Buyurtmasiz, qo'lda yozilgan")} titleLines={2} dim testID="debt-age-none" value={formatMoney(totals.unattributed)} checked={value === "none"} onPress={() => pick("none")}
          side={value === "none" ? <Feather name="check" size={16} color={colors.accent.primary} /> : undefined} />
      ) : null}
    </Group>
  );
}
