import React from "react";
import { ActivityIndicator, Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { PressableScale } from "../Animated";
import { openAppSettings, openLocationSwitch } from "../../lib/outside";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { useT } from "../../i18n";
import type { ShopPointTrouble, useShopPoint } from "../../hooks/useShopPoint";
import { IconTile } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";

type Translate = (ru: string, uz: string) => string;

function troubleWords(trouble: ShopPointTrouble, t: Translate): { text: string; fix?: { label: string; run: () => void } } {
  switch (trouble.why) {
    case "permission": return { text: t("Телефон не разрешает программе знать, где вы.", "Telefon dasturga qayerdaligingizni bilishga ruxsat bermayapti."), fix: { label: t("Открыть настройки", "Sozlamalarni ochish"), run: openAppSettings } };
    case "service": return { text: t("Геолокация выключена в самом телефоне.", "Geolokatsiya telefonning o'zida o'chirilgan."), fix: { label: t("Включить геолокацию", "Geolokatsiyani yoqish"), run: () => { void openLocationSwitch(); } } };
    case "mocked": return { text: t("Телефон подменяет место. Выключите программу подмены и попробуйте ещё раз.", "Telefon joylashuvni almashtirmoqda. Almashtiruvchi dasturni o'chirib, qayta urinib ko'ring.") };
    case "rough": {
      const m = Math.round(trouble.accuracy);
      return { text: t(`Точность ±${m} м — по такому месту магазин не найти. Выйдите на улицу и попробуйте ещё раз.`, `Aniqlik ±${m} m — bunday joydan do'konni topib bo'lmaydi. Ko'chaga chiqib, qayta urinib ko'ring.`) };
    }
    default: return { text: t("Место не нашлось: под крышей телефон не видит спутники. Выйдите наружу и попробуйте ещё раз.", "Joy topilmadi: tom ostida telefon sun'iy yo'ldoshlarni ko'rmaydi. Tashqariga chiqib, qayta urinib ko'ring.") };
  }
}

/**
 * Место магазина на карте.
 *
 * saved — координаты уже лежат в справочнике; locked — менять их может только
 * офис. Раньше экран писал «Координаты обновлены», хотя они лишь ждали
 * «Сохранить», точность не показывал вовсе, а ошибку — по-английски.
 */
export function ShopPointField({ place, saved, locked }: { place: ReturnType<typeof useShopPoint>; saved?: boolean; locked?: boolean }) {
  const t = useT();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const { looking, point, trouble } = place;
  const has = point !== null || saved === true;
  const said = trouble ? troubleWords(trouble, t) : null;
  const hint =
    said ? said.text
    : looking ? t("Ищем место — до двадцати секунд", "Joy qidirilmoqda — yigirma soniyagacha")
    : point ? t("Сохранится вместе с карточкой", "Kartochka bilan birga saqlanadi")
    : locked ? t("Изменить его может офис", "Uni ofis o'zgartira oladi")
    : saved ? t("Чтобы записать заново, нажмите, стоя у магазина", "Qayta yozish uchun do'kon oldida turib bosing")
    : t("Нажмите, стоя у магазина: по этому месту прокладывают путь и проверяют визиты", "Do'kon oldida turib bosing: shu joy bo'yicha yo'l topiladi va tashriflar tekshiriladi");
  const small = { fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18 } as const;
  return (
    <View style={{ gap: 6 }}>
      <Text style={[small, { color: colors.text.secondary }]}>{t("Место на карте", "Xaritadagi joyi")}</Text>
      <PressableScale onPress={() => { void place.take(); }} disabled={looking || locked} haptic="light" accessibilityRole="button" testID="shop-point"
        style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md, minHeight: 58, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: has ? colors.status.successDim : colors.bg.input, ...(has ? null : soft(isDark).inset) }}>
        {looking
          ? <View style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}><ActivityIndicator size="small" color={colors.accent.primary} /></View>
          : <IconTile icon={has ? "check" : "crosshair"} tone={has ? "green" : "brand"} size={36} />}
        <Text style={{ flex: 1, fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, lineHeight: 20, color: colors.text.primary }}>
          {point?.accuracy !== undefined ? t(`Место найдено, точность ±${Math.round(point.accuracy)} м`, `Joy topildi, aniqlik ±${Math.round(point.accuracy)} m`)
            : point || saved ? t("Место записано", "Joyi yozilgan")
            : t("Определить местоположение", "Joylashuvni aniqlash")}
        </Text>
        {locked ? <Feather name="lock" size={16} color={colors.text.tertiary} /> : null}
      </PressableScale>
      <Text testID="shop-point-hint" accessibilityLiveRegion="polite" style={[small, { color: said ? colors.status.dangerInk : colors.text.secondary }]}>{hint}</Text>
      {said?.fix ? <MiniButton label={said.fix.label} height={44} onPress={said.fix.run} style={{ alignSelf: "flex-start" }} /> : null}
    </View>
  );
}
