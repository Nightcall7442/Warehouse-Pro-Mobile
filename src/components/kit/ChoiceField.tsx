/**
 * Поле «выбрать одно из списка»: сейчас выбранное и шторка со строками.
 *
 * Плашки в ряд хороши, пока их три; двадцать территорий занимали весь экран
 * анкеты, и до «Создать» приходилось пролистывать их каждый раз.
 */
import React, { useState } from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { PressableScale } from "../Animated";
import { CheckMark } from "./CheckMark";
import { Group, Row } from "./Group";
import { Sheet } from "./Sheet";

export interface Choice { key: string; label: string; color?: string | null; note?: string }

export function ChoiceField({ label, items, value, onChange, hint, locked, testID }: {
  label: string; items: readonly Choice[]; value: string; onChange: (key: string) => void;
  hint?: string | null;
  /** Видно, что выбрано, но сменить нельзя: почему — в hint. */
  locked?: boolean;
  testID?: string;
}) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const [open, setOpen] = useState(false);
  const now = items.find(i => i.key === value);
  const dot = (color: string) => <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />;
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{label}</Text>
      <PressableScale testID={testID} onPress={() => setOpen(true)} disabled={locked} haptic="light" accessibilityLabel={`${label}: ${now?.label ?? "—"}`}
        style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 50, paddingHorizontal: Spacing.base, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: locked ? undefined : colors.bg.input, ...(locked ? null : soft(isDark).inset) }}>
        {now?.color ? dot(now.color) : null}
        <Text numberOfLines={1} style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: 16, color: colors.text.primary }}>{now?.label ?? "—"}</Text>
        <Feather name={locked ? "lock" : "chevron-down"} size={locked ? 16 : 19} color={colors.text.tertiary} />
      </PressableScale>
      {hint ? <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{hint}</Text> : null}
      <Sheet visible={open} onClose={() => setOpen(false)} title={label} testID={testID ? `${testID}-list` : undefined}>
        <Group>
          {items.map(i => (
            <Row key={i.key} title={i.label} subtitle={i.note} checked={i.key === value} radio lead={<CheckMark on={i.key === value} box={28} />} side={i.color ? dot(i.color) : undefined}
              onPress={() => { onChange(i.key); setOpen(false); }} />
          ))}
        </Group>
      </Sheet>
    </View>
  );
}
