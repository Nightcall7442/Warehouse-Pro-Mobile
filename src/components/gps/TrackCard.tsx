/** Слежение: включатель, как оно идёт на самом деле, последняя точка и сколько их ждёт отправки. */
import { Platform, Switch, Text, View } from "react-native";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { pointTime, trackWords } from "../../lib/gps-words";
import { haptic } from "../../lib/haptics";
import { plural } from "../../lib/plural";
import { useThemeColors } from "../../store/theme";
import type { TrackStatus } from "../../store/tracking";
import { Radii, Spacing, Typography } from "../../theme";
import { Group, IconTile, Row } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";

export function TrackCard({ wants, status, waiting, lastAt, onAsk, onStop }: {
  wants: boolean | null; status: TrackStatus | null; waiting: number; lastAt: number | null; onAsk: () => void; onStop: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const today = useToday();
  const colors = useThemeColors();
  const track = trackWords(status, t);
  const ink = track.tone === "default" ? colors.text.secondary : colors.status[`${track.tone as "success"}Ink`];
  return (
    <Group>
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}>
        <IconTile icon="repeat" tone="brand" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, lineHeight: 21, color: colors.text.primary }}>{t("Авто-слежение", "Avto-kuzatuv")}</Text>
          <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>
            {Platform.OS === "ios"
              ? t("точка, когда вы перемещаетесь, не чаще раза в 2 минуты", "siz harakatlanganda nuqta, 2 daqiqada bir martadan ko'p emas")
              : t("в пути — точка раз в 2 минуты, на месте — раз в 10", "yo'lda — 2 daqiqada bir nuqta, joyida — 10 daqiqada")}
          </Text>
        </View>
        {/*
          Включение идёт через раскрытие, выключение — сразу.

          Правило Google Play: заметное разъяснение ДО системного запроса
          разрешения, и согласие отдельным действием. Системное окно говорит
          «разрешить доступ к местоположению» и НЕ говорит, что след увидит
          начальник, — а человек соглашается именно на это. Отказаться от
          слежки можно без объяснений и мгновенно.
        */}
        <Switch
          testID="gps-track" accessibilityLabel={t("Авто-слежение", "Avto-kuzatuv")}
          value={wants === true} disabled={wants === null}
          onValueChange={on => { haptic("selection"); if (on) onAsk(); else onStop(); }}
          trackColor={{ false: colors.border.strong, true: colors.brand.primary }} thumbColor="#ffffff" ios_backgroundColor={colors.border.strong}
        />
      </View>
      {wants ? (
        <View style={{ gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
            <View style={{ width: 8, height: 8, borderRadius: Radii.full, backgroundColor: ink }} />
            <Text accessibilityLiveRegion="polite" style={{ flex: 1, fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, lineHeight: 20, color: ink }}>{track.title}</Text>
          </View>
          {track.text ? <Text testID="track-notice" style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary }}>{track.text}</Text> : null}
          {track.fix ? <View style={{ alignSelf: "flex-start" }}><MiniButton label={track.fix.label} icon="settings" onPress={track.fix.run} /></View> : null}
        </View>
      ) : null}
      {lastAt !== null ? (
        <View testID="gps-last"><Row title={t("Последняя точка", "Oxirgi nuqta")} value={pointTime(lastAt, lang, today)} /></View>
      ) : null}
      {waiting > 0 ? (
        <Text testID="gps-waiting" style={{ paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, fontFamily: Typography.fontRegular, fontSize: Typography.size.base, lineHeight: 20, color: colors.status.warningInk }}>
          {t(`Не отправлено: ${waiting} ${plural(waiting, "точка", "точки", "точек")}. Отправится само, когда появится связь.`, `Yuborilmagan: ${waiting} ta nuqta. Aloqa paydo bo'lganda o'zi ketadi.`)}
        </Text>
      ) : null}
    </Group>
  );
}
