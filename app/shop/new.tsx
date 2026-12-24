// Warehouse Pro — New Shop v2 (cold palette, Card, Button, PressableScale)
import React, { useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, Image, Alert } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { notify } from "../../src/store/toast";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors, useThemeStore } from "../../src/store/theme";
import { Typography, Radii, safeBottomPadding, soft } from "../../src/theme";
import { Card, Button } from "../../src/components/ui";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { Field, ShopFields } from "../../src/components/shop/ShopFields";
import { ShopPointField } from "../../src/components/shop/ShopPointField";
import type { CreateShopInput } from "../../src/api";
import { useCloseScreen } from "../../src/hooks/useCloseScreen";
import { useLeaveGuard } from "../../src/hooks/useLeaveGuard";
import { useNewPhoto } from "../../src/hooks/useNewPhoto";
import { useShopPoint } from "../../src/hooks/useShopPoint";
import { useShopQueue } from "../../src/store/shop-queue";
import { errorText } from "../../src/lib/error-text";
import { haptic } from "../../src/lib/haptics";
import { ownerOrThrow } from "../../src/lib/offline-guard";
import { askPhoto } from "../../src/lib/pick-photo";
import { EMPTY_SHOP, changedIn, type ShopForm } from "../../src/lib/shop-input";
import { whyWaiting } from "../../src/lib/send-error";
import { uuidv4 } from "../../src/lib/uuid";
import { PressableScale, FadeInItem } from "../../src/components/Animated";
import { useT } from "../../src/i18n";

/** Сколько ждать ответа у прилавка. Дальше магазин уходит без человека, а заказ на него можно оформлять сразу. */
const PATIENCE_MS = 8_000;

export default function NewShopScreen() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const close = useCloseScreen();
  const [form, setForm] = useState<ShopForm>(EMPTY_SHOP);
  const { photo, load: loadPhoto, clear: clearPhoto } = useNewPhoto();
  const place = useShopPoint();
  // Одна анкета — один магазин — один ключ: ответ потерялся, нажали «Создать»
  // ещё раз — сервер узнает его по ключу и второго не заведёт.
  const [idempotencyKey] = useState(uuidv4);
  /** saved — лежит на телефоне и уходит: терять при уходе с экрана уже нечего. */
  const [state, setState] = useState<"filling" | "sending" | "saved">("filling");

  const filled = changedIn(EMPTY_SHOP, form);
  // Точка GPS тоже считается: её получают, стоя у витрины, и потерять её обиднее прочего.
  const leaving = useLeaveGuard(state !== "saved" && (Object.keys(filled).length > 0 || photo !== null || place.point !== null));

  const create = async () => {
    if (state !== "filling") return;
    // Хозяин записи — до запроса: ответ 401 обнуляет вошедшего раньше, чем
    // магазин ляжет в очередь.
    let ownerId: number;
    try { ownerId = ownerOrThrow(); }
    catch (e) { notify.error(errorText(e)); return; }

    setState("sending");
    const input: CreateShopInput & { idempotencyKey: string } = {
      ...filled, name: form.name.trim(), territoryId: form.territoryId ?? undefined, photoUrl: photo?.url,
      gpsLat: place.point?.gpsLat, gpsLng: place.point?.gpsLng, idempotencyKey,
    };
    const outcome = await useShopQueue.getState().submit(input, photo?.uri, ownerId, { patience: PATIENCE_MS, onSaved: () => setState("saved") });

    if (outcome.result === "sent" || outcome.result === "waiting") {
      haptic("success");
      if (outcome.result === "waiting") {
        const why = whyWaiting(outcome.failure, outcome.why);
        notify.info(t(`${why} — магазин сохранён на телефоне и уйдёт сам. Заказ на него можно оформить уже сейчас.`, `${why} — do'kon telefonda saqlandi va o'zi yuboriladi. Unga buyurtmani hozir rasmiylashtirish mumkin.`));
      } else if (outcome.value.photoLost) {
        notify.warning(t("Магазин создан, но фото не сохранилось — добавьте его в карточке магазина", "Do'kon yaratildi, lekin rasm saqlanmadi — uni do'kon kartasida qo'shing"));
      } else {
        notify.success(t("Магазин создан", "Do'kon yaratildi"));
      }
      leaving();
      close();
      return;
    }
    // Анкета осталась на экране: исправить или повторить может только человек.
    setState("filling");
    haptic("error");
    if (outcome.result === "refused") { notify.error(outcome.why); return; }
    Alert.alert(
      t("Магазин НЕ сохранён", "Do'kon SAQLANMADI"),
      t("На телефоне нет места. Освободите место и нажмите «Создать» ещё раз — повтор не создаст второй магазин.", "Telefonda joy yo'q. Joy bo'shating va «Yaratish»ni yana bosing — ikkinchi do'kon yaratilmaydi."),
    );
  };

  return (
    <KeyboardSpace style={{ backgroundColor: colors.bg.primary }}>
      {/* Header gradient */}
      <View style={{ paddingTop: insets.top + 12, paddingBottom: 16, paddingHorizontal: 20, backgroundColor: colors.bg.secondary, ...soft(isDark).raisedSm }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          {/* Спросит useLeaveGuard — и здесь, и на системную «назад». */}
          <TouchableOpacity
            onPress={() => router.back()} accessibilityLabel={t("Закрыть", "Yopish")}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.bg.card, ...soft(isDark).raisedSm, alignItems: "center", justifyContent: "center" }}
          >
            <Feather name="x" size={20} color={colors.text.primary} />
          </TouchableOpacity>
          <Text style={{ fontFamily: Typography.fontBold, fontSize: 18, color: colors.text.primary }}>{t("Новый магазин", "Yangi do'kon")}</Text>
          <View style={{ width: 36 }} />
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingBottom: safeBottomPadding(insets.bottom, 32) }} showsVerticalScrollIndicator={false}
        // Первое касание при открытой клавиатуре иначе уходит на её закрытие: «Создать» жали дважды.
        keyboardShouldPersistTaps="handled">
        <FadeInItem delay={0}>
        {/* Photo */}
        <PressableScale onPress={() => askPhoto(t("Фото магазина", "Do'kon rasmi"), uri => { void loadPhoto(uri); })} haptic="light">
          <Card style={{ width: "100%", height: 160, overflow: "hidden", marginBottom: 20, ...(photo ? soft(isDark).raisedSm : soft(isDark).inset), borderStyle: "dashed", padding: 0 }}>
            {photo ? (
              <>
                <Image source={{ uri: photo.uri }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
                {photo.loading ? (
                  <View testID="photo-loading" style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "rgba(0,0,0,0.45)" }}>
                    <ActivityIndicator color="#ffffff" />
                    <Text style={{ fontFamily: Typography.fontMedium, fontSize: 12, color: "#ffffff" }}>{t("Фото загружается…", "Rasm yuklanmoqda…")}</Text>
                  </View>
                ) : null}
              </>
            ) : (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8 }}>
                <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent.primary + "22", alignItems: "center", justifyContent: "center" }}>
                  <Feather name="camera" size={26} color={colors.accent.primary} />
                </View>
                <Text style={{ fontFamily: Typography.fontSemibold, fontSize: 14, color: colors.text.primary }}>{t("Добавить фото", "Rasm qo'shish")}</Text>
                <Text style={{ fontFamily: Typography.fontRegular, fontSize: 12, color: colors.text.secondary, textAlign: "center" }}>{t("Чтобы доставщики не потерялись", "Kuryerlar adashmasligi uchun")}</Text>
              </View>
            )}
          </Card>
        </PressableScale>

        {photo && (
          <TouchableOpacity onPress={clearPhoto} hitSlop={{ top: 8, bottom: 8 }}
            style={{ alignSelf: "center", marginTop: -12, marginBottom: 16, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.status.dangerDim, paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radii.full }}>
            <Feather name="trash-2" size={13} color={colors.status.danger} />
            <Text style={{ fontFamily: Typography.fontMedium, fontSize: 12, color: colors.status.danger }}>{t("Удалить фото", "Rasmni o'chirish")}</Text>
          </TouchableOpacity>
        )}

        <ShopFields value={form} onChange={patch => setForm(f => ({ ...f, ...patch }))} />
        <Field label={t("Геолокация (опционально)", "Joylashuv (ixtiyoriy)")}><ShopPointField place={place} /></Field>

        {/* Submit */}
        <Button variant="primary" size="lg" fullWidth loading={state !== "filling"} disabled={state !== "filling" || !form.name.trim()}
          onPress={() => { void create(); }}>
          {t("Создать магазин", "Do'kon yaratish")}
        </Button>
        </FadeInItem>
      </ScrollView>
    </KeyboardSpace>
  );
}
