/** Поиск под заголовком: одна высота с чипами, крестик — только когда есть что стирать. */
import React, { useRef } from "react";
import { TextInput, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { useT } from "../../i18n";
import { PressableScale } from "../Animated";

export function SearchField({ value, onChange, placeholder, autoFocus, testID }: {
  value: string; onChange: (text: string) => void; placeholder: string; autoFocus?: boolean; testID?: string;
}) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const input = useRef<TextInput>(null);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm, height: 44, marginHorizontal: Spacing.lg, marginBottom: 10, paddingLeft: 13, paddingRight: 4, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: isDark ? colors.bg.elevated : colors.bg.card, ...soft(isDark).insetSm }}>
      <Feather name="search" size={17} color={colors.text.tertiary} />
      <TextInput
        ref={input} testID={testID} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.text.tertiary} autoFocus={autoFocus}
        autoCorrect={false} autoCapitalize="none" returnKeyType="search" enterKeyHint="search" maxFontSizeMultiplier={1.3} selectionColor={colors.accent.primary}
        style={{ flex: 1, minWidth: 0, height: 44, paddingVertical: 0, fontFamily: Typography.fontMedium, fontSize: Typography.size.md, color: colors.text.primary }}
      />
      {value ? (
        <PressableScale onPress={() => { onChange(""); input.current?.focus(); }} haptic="none" hitSlop={{ top: 4, bottom: 4, left: 6, right: 6 }} accessibilityLabel={t("Очистить", "Tozalash")}
          style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
          <Feather name="x" size={17} color={colors.text.secondary} />
        </PressableScale>
      ) : null}
    </View>
  );
}
