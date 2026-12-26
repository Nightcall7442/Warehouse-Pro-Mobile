import { useRouter } from "expo-router";
import { useT } from "../../i18n";
import { useTrackStore } from "../../store/tracking";
import { FadeInItem } from "../Animated";
import { Group, IconTile, Row } from "../kit/Group";

/**
 * Слежение выключено, и человек об этом знает.
 *
 * Переключатель лежит на экране «GPS», и включают его один раз. Кто о нём не
 * слышал, того на карте руководителя просто нет, и сам он этого не видит.
 * Включает по-прежнему сам человек, здесь только дорога.
 */
export function TrackingOff() {
  const router = useRouter();
  const t = useT();
  const off = useTrackStore(s => s.wants === false);
  if (!off) return null;
  return (
    <FadeInItem>
      <Group>
        <Row testID="tracking-off" lead={<IconTile icon="navigation" tone="amber" />} chevron
          title={t("Слежение выключено", "Kuzatuv o'chirilgan")}
          subtitle={t("Руководитель не видит вас на карте", "Rahbar sizni xaritada ko'rmayapti")} subtitleLines={2}
          onPress={() => router.push("/(tabs)/gps")} />
      </Group>
    </FadeInItem>
  );
}
