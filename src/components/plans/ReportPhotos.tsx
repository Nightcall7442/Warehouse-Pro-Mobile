/**
 * Снимки отчёта: две кнопки на постоянном месте и крупная сетка под ними.
 *
 * Снимок был плиткой в палец, которую нельзя открыть, и смаз видел уже
 * начальник. Нажатие показывает его целиком, пока полка ещё рядом. Свой снимок
 * виден сразу, с телефона; кружок на нём — ещё едет на сервер.
 */
import React, { useState } from "react";
import { ActivityIndicator, Image, Text, View, useWindowDimensions, type ImageStyle, type StyleProp } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useContentWidth } from "../../hooks/useContentWidth";
import { useT } from "../../i18n";
import { photoNow } from "../../lib/keep-photo";
import { useThemeColors } from "../../store/theme";
import type { ReportPhoto } from "../../store/visit-queue";
import { Radii, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { SecureImage } from "../SecureImage";
import { ActionTiles } from "../kit/ActionTiles";
import { SectionHead } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { Sheet } from "../kit/Sheet";
import { useWell } from "../kit/tone";

const GAP = Spacing.sm;
/** Снимок уехал — запись о нём уже другая, а файл или ссылка прежние. */
const keyOf = (p: ReportPhoto) => p.uri ?? p.url;

export function ReportPhotos({ photos, loading, max, onShoot, onChoose, onRemove }: {
  photos: ReportPhoto[];
  loading: ReadonlySet<string>;
  max: number;
  onShoot: () => void;
  onChoose: () => void;
  onRemove: (photo: ReportPhoto) => void;
}) {
  const colors = useThemeColors();
  const well = useWell();
  const t = useT();
  const width = useContentWidth() - Spacing.lg * 2;
  const { height: windowH } = useWindowDimensions();
  /** Крупно. Окно ещё уезжает, а снимка уже может не быть — поэтому запись, а не номер в списке. */
  const [big, setBig] = useState<{ photo?: ReportPhoto; no: number; open: boolean }>({ no: 0, open: false });
  const shut = () => setBig(b => ({ ...b, open: false }));
  const columns = width >= 520 ? 5 : 3;
  const side = Math.max(72, Math.floor((width - GAP * (columns - 1)) / columns));

  return (
    <View>
      <SectionHead title={t("Фотографии", "Rasmlar")} count={photos.length > 0 ? String(photos.length) : undefined} />
      {photos.length < max ? (
        <ActionTiles items={[
          // Пока снимков нет, главное на странице — снять; дальше — отправить.
          { key: "shoot", testID: "report-add-photo", icon: "camera", label: t("Снять фото", "Rasmga olish"), main: photos.length === 0, onPress: onShoot },
          { key: "pick", testID: "report-pick-photo", icon: "image", label: t("Из галереи", "Galereyadan"), said: t("Выбрать из галереи", "Galereyadan tanlash"), onPress: onChoose },
        ]} />
      ) : (
        <Text style={{ paddingHorizontal: Spacing.xs, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary }}>
          {t(`Больше ${max} снимков в один отчёт не войдёт`, `Bitta hisobotga ${max} tadan ortiq rasm sig'maydi`)}
        </Text>
      )}

      {photos.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP, marginTop: Spacing.md }}>
          {photos.map((photo, i) => (
            <View key={keyOf(photo)} testID="report-photo" style={{ width: side, height: side, borderRadius: Radii.lg, borderCurve: "continuous", overflow: "hidden", backgroundColor: well }}>
              <PressableScale onPress={() => setBig({ photo, no: i + 1, open: true })} haptic="none" accessibilityLabel={t(`Открыть снимок ${i + 1}`, `${i + 1}-rasmni ochish`)} style={{ width: side, height: side }}>
                <Shot photo={photo} style={{ width: "100%", height: "100%" }} />
              </PressableScale>
              {photo.uri && loading.has(photo.uri) ? (
                <View testID="photo-loading" pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.35)" }}>
                  <ActivityIndicator color="#fff" />
                </View>
              ) : null}
              {/* Нажимается весь угол, а кружок в нём меньше: снимок он не закрывает. */}
              <PressableScale onPress={() => onRemove(photo)} haptic="light" accessibilityLabel={t(`Убрать снимок ${i + 1}`, `${i + 1}-rasmni olib tashlash`)}
                style={{ position: "absolute", top: 0, right: 0, width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: 28, height: 28, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.6)" }}>
                  <Feather name="x" size={17} color="#fff" />
                </View>
              </PressableScale>
            </View>
          ))}
        </View>
      ) : null}

      <Sheet
        testID="report-photo-big" visible={big.open} onClose={shut} title={t(`Снимок ${big.no}`, `${big.no}-rasm`)}
        footer={
          <MiniButton height={50} tone="danger" icon="trash-2" label={t("Убрать из отчёта", "Hisobotdan olib tashlash")} style={{ alignSelf: "stretch" }} onPress={() => {
            const now = photos.find(p => big.photo && keyOf(p) === keyOf(big.photo));
            if (now) onRemove(now);
            shut();
          }} />
        }
      >
        <View style={{ height: Math.round(Math.min(width * 4 / 3, windowH * 0.58)), borderRadius: Radii.lg, borderCurve: "continuous", overflow: "hidden", backgroundColor: well }}>
          {big.photo ? <Shot photo={big.photo} whole style={{ width: "100%", height: "100%" }} /> : null}
        </View>
      </Sheet>
    </View>
  );
}

function Shot({ photo, whole, style }: { photo: ReportPhoto; /** Целиком, а не вырезкой под плитку. */ whole?: boolean; style: StyleProp<ImageStyle> }) {
  const fit = whole ? "contain" : "cover";
  // resize: снимок с камеры в полный размер занял бы в памяти десятки мегабайт ради плитки.
  return photo.uri
    ? <Image source={{ uri: photoNow(photo.uri) }} resizeMethod="resize" resizeMode={fit} style={style} />
    : <SecureImage uri={photo.url} resizeMode={fit} style={style} />;
}
