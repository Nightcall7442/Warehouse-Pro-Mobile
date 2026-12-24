import { Platform, Switch } from "react-native";
import { useT } from "../i18n";
import type { useBiometricAuth } from "../hooks/useBiometricAuth";
import { haptic } from "../lib/haptics";
import { useThemeColors } from "../store/theme";
import { notify } from "../store/toast";
import { IconTile, Row } from "./kit/Group";

/**
 * Переключатель «Вход по отпечатку и блокировка».
 *
 * Вход по отпечатку, экран блокировки и автоблокировка через пять минут были
 * написаны и покрыты тестами — и недостижимы: enrollBiometric не вызывался
 * нигде, кнопка отпечатка на входе показывалась только при включённом флаге,
 * а включить его было негде. Телефон с долгами клиентов и ценами лежал на
 * прилавке разблокированным. Показывать ли строку, решает группа: датчика
 * может не быть, а линия без строки — дыра в карточке.
 */
export function BiometricRow({ bio }: { bio: Pick<ReturnType<typeof useBiometricAuth>, "biometricEnabled" | "enrollBiometric" | "disableBiometric"> }) {
  const t = useT();
  const colors = useThemeColors();
  const title = Platform.OS === "ios" ? t("Вход с Face ID", "Face ID bilan kirish") : t("Вход по отпечатку", "Barmoq izi bilan kirish");
  const toggle = async (on: boolean) => {
    haptic("selection");
    if (!on) { await bio.disableBiometric(); return; }
    if (!(await bio.enrollBiometric())) notify.error(t("Не удалось подтвердить — биометрия не включена", "Tasdiqlab bo'lmadi — biometriya yoqilmadi"));
  };
  return (
    <Row
      lead={<IconTile icon="lock" tone="green" size={36} />} title={title} titleLines={2}
      note={{ text: t("Закроется на замок, если уйти на 5 минут", "5 daqiqaga chiqsangiz, qulflanadi"), color: colors.text.secondary, lines: 3 }}
      actionWidth={52}
      action={(
        <Switch
          value={bio.biometricEnabled} onValueChange={on => { void toggle(on); }} accessibilityLabel={title}
          trackColor={{ false: colors.border.strong, true: colors.brand.primary }} thumbColor="#ffffff" ios_backgroundColor={colors.border.strong}
        />
      )}
    />
  );
}
