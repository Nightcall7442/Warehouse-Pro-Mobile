import React from "react";
import { ActivityIndicator, Alert, Image, Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useT } from "../../i18n";
import { photoNow } from "../../lib/keep-photo";
import { useThemeColors } from "../../store/theme";
import type { ReportPhoto } from "../../store/visit-queue";
import { Radii, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { SecureImage } from "../SecureImage";
import { Card, IconCircle } from "../ui";

const TILE = 80;

/** Снимки отчёта. Свой снимок виден сразу, с телефона; кружок — ещё едет на сервер. */
export function ReportPhotos({ photos, loading, max, onShoot, onChoose, onRemove }: {
  photos: ReportPhoto[];
  loading: ReadonlySet<string>;
  max: number;
  onShoot: () => void;
  onChoose: () => void;
  onRemove: (photo: ReportPhoto) => void;
}) {
  const colors = useThemeColors();
  const t = useT();
  const ask = () => Alert.alert(t("Добавить фото", "Rasm qo'shish"), undefined, [
    { text: t("Камера", "Kamera"), onPress: onShoot },
    { text: t("Галерея", "Galereya"), onPress: onChoose },
    { text: t("Отмена", "Bekor"), style: "cancel" },
  ]);
  const fill = { width: "100%", height: "100%", borderRadius: Radii.md } as const;

  return (
    <Card style={{ padding: Spacing.lg, marginBottom: Spacing.md }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <IconCircle name="camera" size={14} variant="brand" />
        <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary }}>{t("Фотографии", "Rasmlar")}</Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {photos.map((photo, i) => (
          <View key={photo.uri ?? photo.url} testID="report-photo" style={{ width: TILE, height: TILE, borderRadius: Radii.md, backgroundColor: colors.bg.input }}>
            {/* resize: снимок с камеры в полный размер занял бы в памяти десятки мегабайт ради плитки. */}
            {photo.uri ? <Image source={{ uri: photoNow(photo.uri) }} resizeMethod="resize" style={fill} /> : <SecureImage uri={photo.url} style={fill} />}
            {photo.uri && loading.has(photo.uri) ? (
              <View testID="photo-loading" pointerEvents="none" style={{ position: "absolute", inset: 0, borderRadius: Radii.md, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.35)" }}>
                <ActivityIndicator color="#fff" />
              </View>
            ) : null}
            <PressableScale onPress={() => onRemove(photo)} haptic="light" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={t(`Убрать снимок ${i + 1}`, `${i + 1}-rasmni olib tashlash`)}
              style={{ position: "absolute", top: 4, right: 4, width: 28, height: 28, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.6)" }}>
              <Feather name="x" size={16} color="#fff" />
            </PressableScale>
          </View>
        ))}
        {photos.length < max ? (
          <PressableScale onPress={ask} haptic="light" accessibilityLabel={t("Добавить фото", "Rasm qo'shish")} testID="report-add-photo">
            <View style={{ width: TILE, height: TILE, borderRadius: Radii.md, borderWidth: 2, borderStyle: "dashed", borderColor: colors.border.strong, alignItems: "center", justifyContent: "center" }}>
              <Feather name="camera" size={22} color={colors.text.muted} />
            </View>
          </PressableScale>
        ) : null}
      </View>
      {photos.length >= max ? (
        <Text style={{ marginTop: Spacing.sm, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.secondary }}>
          {t(`Больше ${max} снимков в один отчёт не войдёт`, `Bitta hisobotga ${max} tadan ortiq rasm sig'maydi`)}
        </Text>
      ) : null}
    </Card>
  );
}
