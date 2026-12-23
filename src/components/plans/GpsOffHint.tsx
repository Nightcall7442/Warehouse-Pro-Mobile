import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform, Text } from "react-native";
import { Feather } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useFocusEffect } from "expo-router";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { IconTile } from "../kit/Group";
import { useT } from "../../i18n";

type Problem = "service" | "permission" | null;

/** Что мешает телефону знать своё место. Только читает: спрашивать — по нажатию. */
async function whatIsOff(): Promise<{ problem: Problem; canAsk: boolean }> {
  const [allowed, on] = await Promise.all([
    Location.getForegroundPermissionsAsync(),
    // Разрешение дано, а сама геолокация в шторке телефона выключена: точек
    // нет так же, а подсказка об этом молчала.
    Location.hasServicesEnabledAsync ? Location.hasServicesEnabledAsync() : Promise.resolve(true),
  ]);
  if (allowed.status !== "granted") return { problem: "permission", canAsk: allowed.canAskAgain === true };
  return { problem: on === false ? "service" : null, canAsk: false };
}

/**
 * «Геолокация выключена» над списком визитов.
 *
 * Без неё визиты отмечаются, но ни одна точка не уходит: на карте у начальника
 * агента нет, а проверка на подлог видит «нет GPS» и записывает визиты в
 * подозрительные — с вычетом из зарплаты. Агент об этом не узнавал никак:
 * отметка проходила молча. Одна строка с дорогой туда, где это включается;
 * сама она ничего не спрашивает — системное окно поверх плана дня читается
 * как сбой.
 */
export function GpsOffHint() {
  const t = useT();
  const colors = useThemeColors();
  const [off, setOff] = useState<{ problem: Problem; canAsk: boolean }>({ problem: null, canAsk: false });
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const check = useCallback(() => {
    whatIsOff().then(next => { if (alive.current) setOff(next); }).catch(() => {});
  }, []);
  useFocusEffect(useCallback(() => {
    check();
    // Вернулись из настроек — экран всё это время был открыт, фокус не менялся.
    const sub = AppState.addEventListener("change", s => { if (s === "active") check(); });
    return () => sub.remove();
  }, [check]));

  const fix = async () => {
    if (off.problem === "permission" && off.canAsk) {
      await Location.requestForegroundPermissionsAsync().catch(() => null);
      check();
      return;
    }
    if (off.problem === "service" && Platform.OS === "android") {
      try { await Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS"); return; } catch { /* оболочка без этого экрана — общие настройки */ }
    }
    void Linking.openSettings?.();
  };

  if (!off.problem) return null;
  return (
    <PressableScale onPress={() => { void fix(); }} haptic="light" style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md, padding: Spacing.md, paddingRight: Spacing.base, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: colors.status.warningDim }}>
      <IconTile icon="map-pin" tone="amber" size={36} />
      <Text style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.primary }}>
        {off.problem === "service"
          ? t("Геолокация выключена в самом телефоне — визиты не подтверждаются координатами. Нажмите, чтобы включить.", "Geolokatsiya telefonning o'zida o'chirilgan — tashriflar koordinatalar bilan tasdiqlanmaydi. Yoqish uchun bosing.")
          : t("Геолокация выключена — визиты не подтверждаются координатами. Нажмите, чтобы разрешить.", "Geolokatsiya o'chiq — tashriflar koordinatalar bilan tasdiqlanmaydi. Ruxsat berish uchun bosing.")}
      </Text>
      <Feather name="chevron-right" size={18} color={colors.text.secondary} />
    </PressableScale>
  );
}
