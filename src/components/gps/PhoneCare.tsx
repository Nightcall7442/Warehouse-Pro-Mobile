/**
 * Чтобы телефон не закрывал программу в кармане: что включить именно на этом.
 *
 * Обычно свёрнуто. Было замечено, что слежение обрывалось (lib/track-gap), —
 * раскрыто само и сказано, когда.
 */
import { useEffect, useState } from "react";
import { AppState, Platform, Text, View } from "react-native";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { isSavingPower } from "../../lib/battery";
import { gapHours } from "../../lib/gps-words";
import { openAppSettings } from "../../lib/outside";
import { careSteps } from "../../lib/phone-care";
import { forgetGap } from "../../lib/track-gap";
import { useThemeColors } from "../../store/theme";
import { useTrackStore } from "../../store/tracking";
import { Radii, Spacing, Typography } from "../../theme";
import { Group, IconTile, Row } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";

/** Режим экономии заряда: включают и выключают шторкой, поэтому спрашиваем при каждом возврате. */
function useSavingPower(): boolean {
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    const look = async () => { const on = await isSavingPower(); if (alive) setSaving(on); };
    void look();
    const sub = AppState.addEventListener("change", s => { if (s === "active") void look(); });
    return () => { alive = false; sub.remove(); };
  }, []);
  return saving;
}

export function PhoneCare() {
  const t = useT();
  const lang = useLang();
  const today = useToday();
  const colors = useThemeColors();
  const gap = useTrackStore(s => s.gap);
  const saving = useSavingPower();
  const [open, setOpen] = useState(false);
  // iPhone программу сам не закрывает: сказать нечего, пока не оборвалось.
  if (!gap && Platform.OS === "ios") return null;

  const shown = open || gap !== null;
  const steps = [...(saving ? [t("Выключите режим экономии заряда: в нём телефон снимает точки реже.", "Quvvatni tejash rejimini o'chiring: unda telefon nuqtalarni kamroq oladi.")] : []), ...careSteps(t)];
  const words = { fontFamily: Typography.fontRegular, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary } as const;
  return (
    <Group testID="phone-care">
      <Row
        lead={<IconTile icon={gap ? "alert-triangle" : "shield"} tone={gap ? "amber" : "blue"} />}
        title={gap ? t("Слежение прерывалось", "Kuzatuv uzilgan") : t("Чтобы слежение не обрывалось", "Kuzatuv uzilmasligi uchun")} titleLines={2}
        subtitle={gap ? gapHours(gap, lang, t, today) : saving ? t("включена экономия заряда", "quvvat tejash yoqilgan") : t("что включить в телефоне", "telefonda nimani yoqish kerak")}
        chevron={gap ? undefined : open ? "up" : "down"} onPress={gap ? undefined : () => setOpen(v => !v)}
      />
      {shown ? (
        <View style={{ gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}>
          {gap ? (
            <Text testID="gap-words" style={words}>
              {t(`Точек не было, а вы за это время уехали на ${String(gap.km).replace(".", ",")} км. Обычно это значит, что телефон закрыл программу в кармане.`, `Nuqtalar bo'lmagan, siz esa shu vaqtda ${String(gap.km).replace(".", ",")} km ketgansiz. Odatda bu telefon dasturni cho'ntakda yopganini bildiradi.`)}
            </Text>
          ) : null}
          {steps.map((step, i) => (
            <View key={step} style={{ flexDirection: "row", gap: Spacing.md }}>
              <View style={{ width: 24, height: 24, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", backgroundColor: colors.brand.primaryDim }}>
                <Text maxFontSizeMultiplier={1.1} style={{ fontFamily: Typography.fontBold, fontSize: 13, color: colors.accent.primary }}>{i + 1}</Text>
              </View>
              <Text style={[words, { flex: 1, color: colors.text.primary, paddingTop: 2 }]}>{step}</Text>
            </View>
          ))}
          <View style={{ flexDirection: "row", gap: Spacing.sm }}>
            <MiniButton grow label={t("Настройки программы", "Dastur sozlamalari")} icon="settings" onPress={openAppSettings} />
            {gap ? <MiniButton label={t("Готово", "Tayyor")} tone="quiet" onPress={forgetGap} testID="gap-done" /> : null}
          </View>
        </View>
      ) : null}
    </Group>
  );
}
