import { useEffect, useState } from "react";
import * as Updates from "expo-updates";
import { useT } from "../i18n";
import { lookForUpdate } from "../lib/app-update";
import { useThemeColors } from "../store/theme";
import { notify } from "../store/toast";

type AppUpdate = { ready: boolean; version: string | null; turning: boolean; turnOn: () => void };

/**
 * Новая версия скачана и ждёт.
 *
 * Само приложение не перезапускается никогда: человек может стоять в магазине с
 * наполовину набранным заказом. Не нажмёт — версия включится при следующем запуске.
 */
export function useAppUpdate(): AppUpdate {
  const t = useT();
  const colors = useThemeColors();
  const { isUpdateAvailable, isUpdatePending, downloadedUpdate } = Updates.useUpdates();
  const [turning, setTurning] = useState(false);
  const manifest = downloadedUpdate?.manifest as { extra?: { expoClient?: { version?: string } } } | undefined;

  /*
    Версию, упавшую при запуске, телефон больше не включит, но библиотека при
    каждом запуске снова зовёт её скачанной — и строка звала бы нажимать впустую.
    Спросишь заново — ответит честно: такой новой (isUpdateAvailable) нет.
  */
  useEffect(() => { if (isUpdatePending) void lookForUpdate(); }, [isUpdatePending]);

  const turnOn = () => {
    // Перезапуск ждёт, пока закончится начатый вопрос серверу: без связи это секунды.
    if (turning) return;
    setTurning(true);
    Updates.reloadAsync({ reloadScreenOptions: { backgroundColor: colors.bg.primary, spinner: { color: colors.brand.primary, size: "large" } } })
      .catch(() => {
        setTurning(false);
        notify.error(t("Не получилось. Закройте приложение совсем и откройте снова", "Bo'lmadi. Ilovani butunlay yoping va qayta oching"));
      });
  };
  return { ready: isUpdateAvailable && isUpdatePending, version: manifest?.extra?.expoClient?.version ?? null, turning, turnOn };
}
