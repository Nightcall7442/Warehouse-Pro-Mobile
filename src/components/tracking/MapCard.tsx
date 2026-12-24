/** Карта команды: карточкой над списком или во весь экран. Страница карты при этом одна — заново не грузится. */
import React from "react";
import { View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { WebView } from "react-native-webview";
import { useT } from "../../i18n";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, soft } from "../../theme";
import { PressableScale } from "../Animated";
import YandexMapView, { type MapMarker } from "../YandexMapView";

export function MapCard({ ref, markers, focusId, height, big, onBig, onMarker }: {
  ref: React.Ref<WebView>;
  markers: MapMarker[]; focusId?: number;
  /** Высота над списком; во весь экран — сколько есть. */
  height: number;
  big: boolean; onBig: (big: boolean) => void;
  onMarker: (id: number) => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  return (
    <View style={{ ...(big ? { flex: 1, marginBottom: Spacing.md } : { height }), marginHorizontal: Spacing.lg, marginTop: Spacing.xs, borderRadius: Radii.xl, borderCurve: "continuous", backgroundColor: colors.bg.elevated, ...soft(isDark).raised }}>
      <View style={{ flex: 1, borderRadius: Radii.xl - 1, borderCurve: "continuous", overflow: "hidden" }}>
        <YandexMapView ref={ref} markers={markers} focusId={focusId} onMarkerPress={onMarker} />
        {/* Сверху: внизу справа — знак Яндекс Карт, закрывать его нельзя. */}
        <PressableScale testID="map-big" onPress={() => onBig(!big)} accessibilityLabel={big ? t("Свернуть карту", "Xaritani yig'ish") : t("Карта на весь экран", "Xarita butun ekranga")}
          style={{ position: "absolute", top: 10, right: 10, width: 44, height: 44, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.card, boxShadow: "0 2px 8px rgba(0,0,0,0.25)" }}>
          <Feather name={big ? "minimize-2" : "maximize-2"} size={18} color={colors.accent.primary} />
        </PressableScale>
      </View>
    </View>
  );
}
