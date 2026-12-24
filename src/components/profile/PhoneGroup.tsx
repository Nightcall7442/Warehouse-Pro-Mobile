/**
 * То, что человек настраивает у себя на телефоне: тема, язык, отпечаток.
 *
 * Тем было две, и пути назад не было: тронул переключатель раз — и приложение
 * больше не темнело вечером вместе с телефоном.
 */
import React from "react";
import { View } from "react-native";
import { useBiometricAuth } from "../../hooks/useBiometricAuth";
import { useLang, useLangStore, useT } from "../../i18n";
import { themeInForce, useThemeStore } from "../../store/theme";
import { Spacing } from "../../theme";
import { BiometricRow } from "../BiometricRow";
import { ChoiceTiles } from "../kit/ChoiceTiles";
import { Group, IconTile, Row, SectionHead } from "../kit/Group";
import { Segmented } from "../kit/Segmented";

export function PhoneGroup() {
  const t = useT();
  const lang = useLang();
  const setLang = useLangStore(s => s.setLang);
  const theme = useThemeStore(s => themeInForce(s.userChoice, s.tenantTheme));
  const setTheme = useThemeStore(s => s.setTheme);
  const isDark = useThemeStore(s => s.isDark);
  const bio = useBiometricAuth();
  // Нет датчика или не заведён ни один палец — включать нечего.
  const lockable = !bio.loading && bio.capabilities.hasHardware && bio.capabilities.isEnrolled;

  return (
    <View>
      <SectionHead title={t("Телефон", "Telefon")} />
      <Group testID="profile-phone">
        <Row lead={<IconTile icon={isDark ? "moon" : "sun"} tone="amber" size={36} />} title={t("Тема", "Mavzu")}
          below={(
            <View style={{ marginTop: Spacing.sm }}>
              <ChoiceTiles testID="theme" label={t("Тема", "Mavzu")} value={theme} onChange={setTheme} items={[
                { key: "system", icon: "smartphone", label: t("Как в телефоне", "Telefon bo'yicha") },
                { key: "light", icon: "sun", label: t("Светлая", "Yorug'") },
                { key: "dark", icon: "moon", label: t("Тёмная", "Qorong'i") },
              ]} />
            </View>
          )} />
        <Row lead={<IconTile icon="globe" tone="blue" size={36} />} title={t("Язык", "Til")}
          below={(
            <View style={{ marginTop: Spacing.sm }}>
              {/* Каждый язык назван на самом себе: это и есть подпись переключателя. */}
              <Segmented testID="lang" label={t("Язык", "Til")} value={lang} onChange={v => { void setLang(v); }} items={[
                { key: "ru", label: "Русский" }, // i18n-ignore
                { key: "uz", label: "O'zbekcha" },
              ]} />
            </View>
          )} />
        {lockable ? <BiometricRow bio={bio} /> : null}
      </Group>
    </View>
  );
}
