/** Поле с подписью, единицей справа и строкой под ним: что получилось или что не так. */
import React, { useState } from "react";
import { Text, TextInput, View, type TextInputProps } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useT } from "../../i18n";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { PressableScale } from "../Animated";

type Passed = Pick<TextInputProps, "keyboardType" | "placeholder" | "maxLength" | "autoFocus" | "testID" | "editable" | "returnKeyType" | "selectTextOnFocus" | "autoCapitalize" | "autoCorrect" | "autoComplete" | "onSubmitEditing" | "submitBehavior">;

export function InputField({ label, value, onChange, unit, hint, error, lines = 1, words, secret, inputRef, ...rest }: Passed & {
  label: string; value: string; onChange: (text: string) => void;
  /** Пароль: точками, а глаз справа показывает набранное. */
  secret?: boolean;
  /** В строку пишут слова, а не число: обычным начертанием и помельче. */
  words?: boolean;
  /** Чтобы «Далее» на клавиатуре вело в это поле. */
  inputRef?: React.Ref<TextInput>;
  unit?: string; hint?: string | null; error?: string | null;
  /** Больше одной — поле для текста, а не для числа. */
  lines?: number;
}) {
  const t = useT();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const [seen, setSeen] = useState(false);
  const said = error ?? hint;
  const text = lines > 1;
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 50, paddingHorizontal: Spacing.base, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: colors.bg.input, ...soft(isDark).inset }}>
        <TextInput {...rest} ref={inputRef} value={value} onChangeText={onChange} secureTextEntry={secret && !seen} multiline={text} numberOfLines={text ? lines : undefined} textAlignVertical={text ? "top" : "center"} accessibilityLabel={label} placeholderTextColor={colors.text.tertiary} selectionColor={colors.accent.primary} maxFontSizeMultiplier={1.3}
          style={{
            flex: 1, minWidth: 0, minHeight: text ? 14 + lines * 21 + 14 : 50, paddingVertical: text ? 14 : 0, color: colors.text.primary,
            ...(text ? { fontFamily: Typography.fontMedium, fontSize: Typography.size.md, lineHeight: 21 } : words ? { fontFamily: Typography.fontMedium, fontSize: 16 } : { fontFamily: Typography.fontSemibold, fontSize: Typography.size.lg, fontVariant: ["tabular-nums"] }),
          }} />
        {unit ? <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.md, color: colors.text.tertiary }}>{unit}</Text> : null}
        {secret ? (
          <PressableScale onPress={() => setSeen(v => !v)} haptic="none" accessibilityLabel={seen ? t("Скрыть пароль", "Parolni yashirish") : t("Показать пароль", "Parolni ko'rsatish")}
            style={{ width: 44, height: 44, marginRight: -Spacing.md, alignItems: "center", justifyContent: "center" }}>
            <Feather name={seen ? "eye-off" : "eye"} size={18} color={colors.text.secondary} />
          </PressableScale>
        ) : null}
      </View>
      {said ? <Text accessibilityLiveRegion="polite" style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: error ? colors.status.dangerInk : colors.text.secondary }}>{said}</Text> : null}
    </View>
  );
}
