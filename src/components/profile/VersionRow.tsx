import { useState } from "react";
import Constants from "expo-constants";
import { useAppUpdate } from "../../hooks/useAppUpdate";
import { useT } from "../../i18n";
import { lookForUpdate } from "../../lib/app-update";
import { useThemeColors } from "../../store/theme";
import { notify } from "../../store/toast";
import { Group, IconTile, Row } from "../kit/Group";

/**
 * Версия приложения внизу профиля. Нажатие спрашивает, нет ли новой: «откройте
 * профиль и нажмите на версию» объяснить по телефону проще, чем «закройте
 * приложение совсем и откройте два раза».
 */
export function VersionRow() {
  const t = useT();
  const colors = useThemeColors();
  const { ready, version, turning, turnOn } = useAppUpdate();
  const [asking, setAsking] = useState(false);

  const look = async () => {
    setAsking(true);
    const answer = await lookForUpdate();
    setAsking(false);
    if (answer === "latest") notify.success(t("У вас последняя версия", "Sizda eng so'nggi versiya"));
    if (answer === "offline") notify.error(t("Не удалось проверить. Попробуйте позже", "Tekshirib bo'lmadi. Keyinroq urinib ko'ring"));
  };

  const note = turning
    ? t("Включаем…", "Yoqilmoqda…")
    : ready
      ? version
        ? t(`Вышла версия ${version}. Нажмите, чтобы включить`, `${version} versiya chiqdi. Yoqish uchun bosing`)
        : t("Вышла новая версия. Нажмите, чтобы включить", "Yangi versiya chiqdi. Yoqish uchun bosing")
      : asking
        ? t("Проверяем…", "Tekshirilmoqda…")
        : t("Проверить, нет ли новой", "Yangisi chiqqanini tekshirish");

  return (
    <Group testID="profile-version">
      <Row testID="profile-version-row" lead={<IconTile icon={ready ? "download" : "info"} tone={ready ? "green" : "purple"} size={36} />}
        title={t("Версия приложения", "Ilova versiyasi") + " " + (Constants.expoConfig?.version ?? "—")}
        note={{ text: note, color: ready ? colors.accent.primary : colors.text.secondary, lines: 2 }}
        onPress={ready ? turnOn : () => { void look(); }} />
    </Group>
  );
}
