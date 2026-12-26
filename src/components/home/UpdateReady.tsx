import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { useAppUpdate } from "../../hooks/useAppUpdate";
import { useT } from "../../i18n";
import { Group, IconTile, Row } from "../kit/Group";

/**
 * Вышла новая версия — строкой на главной.
 *
 * Скачивается она через секунды после запуска, и строка, вставшая сама, сдвинула
 * бы «Новый заказ» под пальцем. Поэтому встаёт она, только когда на главную пришли:
 * с другой вкладки или вернувшись в приложение.
 */
export function UpdateReady() {
  const t = useT();
  const { ready, version, turning, turnOn } = useAppUpdate();
  const waiting = useRef(ready);
  const [shown, setShown] = useState(false);
  useEffect(() => { waiting.current = ready; }, [ready]);

  const look = useCallback(() => setShown(waiting.current), []);
  useFocusEffect(look);
  useEffect(() => {
    const sub = AppState.addEventListener("change", state => { if (state === "active") look(); });
    return () => sub.remove();
  }, [look]);

  if (!shown || !ready) return null;
  return (
    <Group>
      <Row testID="update-ready" lead={<IconTile icon="download" tone="green" />} chevron
        title={version ? t(`Вышла версия ${version}`, `${version} versiya chiqdi`) : t("Вышла новая версия", "Yangi versiya chiqdi")}
        subtitle={turning ? t("Включаем…", "Yoqilmoqda…") : t("Нажмите, чтобы включить", "Yoqish uchun bosing")}
        onPress={turnOn} />
    </Group>
  );
}
