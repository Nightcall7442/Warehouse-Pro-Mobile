/** На главной: слежение сегодня обрывалось. Страницу «GPS» без повода не открывают, а дыру на карте видит только начальник. */
import { useRouter } from "expo-router";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { gapHours } from "../../lib/gps-words";
import { dots } from "../../lib/text";
import { useTrackStore } from "../../store/tracking";
import { Group, IconTile, Row } from "../kit/Group";

export function TrackGapNote() {
  const t = useT();
  const lang = useLang();
  const today = useToday();
  const router = useRouter();
  const gap = useTrackStore(s => s.gap);
  if (!gap) return null;
  return (
    <Group>
      <Row testID="track-gap" lead={<IconTile icon="alert-triangle" tone="amber" />} title={t("Слежение прерывалось", "Kuzatuv uzilgan")}
        subtitle={dots(gapHours(gap, lang, t, today), t("что сделать", "nima qilish kerak"))} chevron onPress={() => router.push("/(tabs)/gps")} />
    </Group>
  );
}
