import { useState } from "react";
import { View, Text, Modal, Pressable, TextInput, ScrollView, Image, Alert } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import * as ImagePicker from "expo-image-picker";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Typography, Spacing, Radii, safeBottomPadding, soft } from "../../theme";
import { Button } from "../ui";
import { useT } from "../../i18n";
import { PROOF_MAX_PHOTOS, type Signature } from "../../lib/delivery-proof";
import { SignaturePad } from "./SignaturePad";

/*
  «Подтверждение вручения» — после «Доставлено».

  ── Зачем ──────────────────────────────────────────────────────────────────

  Магазин через неделю говорит «товар не получали» — и офису нечего показать,
  кроме слова курьера. Здесь курьер снимает товар у прилавка, даёт
  расписаться пальцем и записывает, кто принял. Всё необязательно и
  пропускается одной кнопкой: у двери очередь, и доставка уже отмечена —
  подтверждение к ней прикладывается, а не задерживает её.

  ── Куда уходит ────────────────────────────────────────────────────────────

  Экран ничего не шлёт сам: всё ложится в очередь подтверждений
  (store/proof-queue) и уходит, когда «Доставлено» по заказу уже на сервере.
  Без связи — так же, только позже.
*/

export interface HandoverProof {
  photoUris: string[];
  signature?: Signature;
  recipientName?: string;
}

/** Предел ручки (courier.saveProof: recipientName ≤ 120). */
const NAME_MAX = 120;

export function HandoverSheet({ order, onSkip, onSave }: {
  order: { id: number; orderNumber?: string; shopName?: string | null } | null;
  onSkip: () => void;
  onSave: (proof: HandoverProof) => void;
}) {
  if (!order) return null;
  // Новый заказ — чистый лист: фото и подпись прошлой точки не наследуются.
  return <SheetBody key={order.id} order={order} onSkip={onSkip} onSave={onSave} />;
}

function SheetBody({ order, onSkip, onSave }: {
  order: { id: number; orderNumber?: string; shopName?: string | null };
  onSkip: () => void;
  onSave: (proof: HandoverProof) => void;
}) {
  const colors = useThemeColors();
  const { isDark } = useThemeStore();
  const insets = useSafeAreaInsets();
  const t = useT();
  const [photos, setPhotos] = useState<string[]>([]);
  const [signature, setSignature] = useState<Signature | null>(null);
  const [name, setName] = useState("");
  // Пока палец на поле подписи, шторка не прокручивается: иначе росчерк вниз двигал бы окно.
  const [signing, setSigning] = useState(false);

  const ready = photos.length > 0 || signature !== null || name.trim().length > 0;

  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(t("Нет доступа", "Ruxsat yo'q"), t("Разрешите доступ к камере в настройках", "Sozlamalarda kameraga ruxsat bering"));
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7 });
    const uri = !result.canceled ? result.assets?.[0]?.uri : undefined;
    if (uri) setPhotos(p => [...p, uri].slice(0, PROOF_MAX_PHOTOS));
  };

  const save = () => {
    if (!ready) return;
    onSave({
      photoUris: photos,
      ...(signature ? { signature } : null),
      ...(name.trim() ? { recipientName: name.trim() } : null),
    });
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onSkip}>
      {/* На Android окно Modal живёт вне корня жестов приложения: без своего корня подпись не ловит палец. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <Pressable
            onPress={onSkip}
            accessibilityLabel={t("Пропустить", "O'tkazib yuborish")}
            style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg.overlayDark }}
          />
          <View
            testID="handover-sheet"
            style={{
              backgroundColor: colors.bg.secondary,
              borderTopLeftRadius: Radii.xxl, borderTopRightRadius: Radii.xxl,
              ...soft(isDark).raisedLg,
              paddingHorizontal: Spacing.base, paddingTop: Spacing.lg,
              paddingBottom: safeBottomPadding(insets.bottom, Spacing.base),
              maxHeight: "94%",
            }}
          >
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} scrollEnabled={!signing}>
              <Text accessibilityRole="header" style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.xl, color: colors.text.primary }}>
                {t("Подтверждение вручения", "Topshirish tasdig'i")}
              </Text>
              <Text numberOfLines={1} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.tertiary, marginTop: 2 }}>
                {[order.orderNumber, order.shopName].filter(Boolean).join(" → ")}
              </Text>
              <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.secondary, marginTop: Spacing.sm }}>
                {t("Доставка уже отмечена. Фото, подпись и имя — по желанию: пригодятся, если магазин потом скажет, что товар не получал.",
                  "Yetkazish allaqachon belgilangan. Rasm, imzo va ism — ixtiyoriy: do'kon keyin tovarni olmadim desa, asqotadi.")}
              </Text>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: Spacing.base }}>
                {photos.map((uri, i) => (
                  <View key={uri} style={{ width: 72, height: 72, borderRadius: Radii.md, overflow: "hidden", backgroundColor: colors.bg.input }}>
                    <Image source={{ uri }} style={{ width: "100%", height: "100%" }} />
                    <Pressable
                      onPress={() => setPhotos(p => p.filter((_, j) => j !== i))}
                      accessibilityRole="button"
                      accessibilityLabel={t("Убрать фото", "Rasmni olib tashlash")}
                      hitSlop={8}
                      style={{ position: "absolute", top: 2, right: 2, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.card }}
                    >
                      <Feather name="x" size={14} color={colors.text.primary} />
                    </Pressable>
                  </View>
                ))}
                {photos.length < PROOF_MAX_PHOTOS && (
                  <Pressable
                    testID="handover-photo"
                    onPress={() => { void takePhoto(); }}
                    accessibilityRole="button"
                    style={{ minWidth: 72, height: 72, paddingHorizontal: 12, borderRadius: Radii.md, alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: colors.bg.card, ...soft(isDark).raisedSm }}
                  >
                    <Feather name="camera" size={18} color={colors.text.primary} />
                    <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.xs, color: colors.text.secondary }}>{t("Фото", "Rasm")}</Text>
                  </Pressable>
                )}
              </View>

              <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.xs, color: colors.text.secondary, marginTop: Spacing.base, marginBottom: 6 }}>
                {t("Подпись получателя", "Qabul qiluvchi imzosi")}
              </Text>
              <View onTouchStart={() => setSigning(true)} onTouchEnd={() => setSigning(false)} onTouchCancel={() => setSigning(false)}>
                <SignaturePad onChange={setSignature} />
              </View>

              <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.xs, color: colors.text.secondary, marginTop: Spacing.sm, marginBottom: 6 }}>
                {t("Кто принял", "Kim qabul qildi")}
              </Text>
              <TextInput
                testID="handover-name"
                value={name}
                onChangeText={setName}
                maxLength={NAME_MAX}
                placeholder={t("Имя продавца или хозяина", "Sotuvchi yoki egasining ismi")}
                placeholderTextColor={colors.text.tertiary}
                style={{
                  minHeight: 48, borderRadius: Radii.md,
                  backgroundColor: colors.bg.input, color: colors.text.primary, ...soft(isDark).inset,
                  paddingHorizontal: 12, paddingVertical: 10,
                  fontFamily: Typography.fontRegular, fontSize: Typography.size.base,
                }}
              />

              <View style={{ flexDirection: "row", gap: 10, marginTop: Spacing.base }}>
                <Button testID="handover-skip" variant="secondary" onPress={onSkip} style={{ flex: 1 }}>{t("Пропустить", "O'tkazib yuborish")}</Button>
                <Button testID="handover-save" variant="primary" icon="check" onPress={save} disabled={!ready} style={{ flex: 1 }}>{t("Сохранить", "Saqlash")}</Button>
              </View>
            </ScrollView>
          </View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
