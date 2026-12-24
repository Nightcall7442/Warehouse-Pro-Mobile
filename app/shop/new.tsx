// Warehouse Pro — New Shop v2 (cold palette, Card, Button, PressableScale)
import React, { useState, useRef } from "react";
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, Image, Alert } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { notify } from "../../src/store/toast";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors, useThemeStore } from "../../src/store/theme";
import { Typography, Radii, safeBottomPadding, soft } from "../../src/theme";
import { Card, Button } from "../../src/components/ui";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { Field, ShopFields } from "../../src/components/shop/ShopFields";
import { ShopPointField } from "../../src/components/shop/ShopPointField";
import { createShop, type CreateShopInput } from "../../src/api";
import { useLeaveGuard } from "../../src/hooks/useLeaveGuard";
import { useNewPhoto } from "../../src/hooks/useNewPhoto";
import { useShopPoint } from "../../src/hooks/useShopPoint";
import { uuidv4, isRetryableError } from "../../src/store/offline";
import { useShopQueue } from "../../src/store/shop-queue";
import { errorText } from "../../src/lib/error-text";
import { ownerOrThrow } from "../../src/lib/offline-guard";
import { askPhoto } from "../../src/lib/pick-photo";
import { EMPTY_SHOP, changedIn, type ShopForm } from "../../src/lib/shop-input";
import { SHOP_FIGURES } from "../../src/lib/stale-keys";
import { PressableScale, FadeInItem } from "../../src/components/Animated";
import { useT } from "../../src/i18n";

export default function NewShopScreen() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { isDark } = useThemeStore();
  const t = useT();
  const qc = useQueryClient();
  const [form, setForm] = useState<ShopForm>(EMPTY_SHOP);
  const { photo, load: loadPhoto, clear: clearPhoto, link: photoLink } = useNewPhoto("shops");
  const place = useShopPoint();

  /**
   * Метка попытки, одна на всё время заполнения формы.
   *
   * Генерируется при открытии экрана и НЕ меняется между нажатиями «Создать».
   * В этом весь смысл: если первый запрос дошёл до сервера и магазин создался,
   * а ответ потерялся, повтор придёт с тем же ключом — сервер узнает его и
   * вернёт уже созданный магазин вместо второго. Ключ, сгенерированный на
   * каждый запрос, не защищал бы ни от чего.
   *
   * useRef, а не useState: значение не влияет на отрисовку, а пересоздавать его
   * при каждом рендере нельзя.
   */
  const idempotencyKeyRef = useRef(uuidv4());
  const filled = changedIn(EMPTY_SHOP, form);
  // Точка GPS тоже считается: её получают, стоя у витрины, и потерять её обиднее прочего.
  const leaving = useLeaveGuard(Object.keys(filled).length > 0 || photo !== null || place.point !== null);

  const shopInput = (photoUrl?: string): CreateShopInput & { idempotencyKey: string } => ({
    ...filled, name: form.name.trim(), territoryId: form.territoryId ?? undefined, photoUrl,
    gpsLat: place.point?.gpsLat, gpsLng: place.point?.gpsLng, idempotencyKey: idempotencyKeyRef.current,
  });
  // Адрес снимка, загруженного до сорвавшегося создания: в очередь уйдёт он, и
  // файл не погонят по слабой связи второй раз.
  const photoUrlRef = useRef<string | undefined>(undefined);

  const mutation = useMutation({
    // Хозяин магазина — до запроса: ответ 401 обнулит вошедшего раньше, чем
    // сработает onError, и магазин лёг бы в очередь ничьим (см. shop-queue add).
    // Вошедшего нет уже сейчас — отказ здесь же: запрос не уходит, onError
    // покажет «Сессия закончилась» (не сетевая ошибка — в очередь не ляжет).
    onMutate: () => ownerOrThrow(),
    mutationFn: async () => {
      photoUrlRef.current = undefined;
      photoUrlRef.current = await photoLink();
      return createShop(shopInput(photoUrlRef.current));
    },
    onSuccess: (res) => {
      // Следующий магазин — новая попытка, и ключ ему нужен свой. Без этого
      // экран, открытый повторно без размонтирования, отправил бы второй
      // магазин под ключом первого и получил бы в ответ первый.
      idempotencyKeyRef.current = uuidv4();
      for (const queryKey of SHOP_FIGURES) void qc.invalidateQueries({ queryKey });
      leaving();
      router.back();
      // Повтор после оборванной связи — не ошибка и не второй магазин.
      notify.success(res?.idempotent ? t("Магазин уже был создан", "Do'kon allaqachon yaratilgan") : t("Магазин создан", "Do'kon yaratildi"));
    },
    onError: async (e: Error, _vars, ownerId) => {
      /*
        Связи нет — магазин ложится в очередь (store/shop-queue) с тем же
        ключом попытки: дошёл ли первый запрос, сервер узнает по ключу. Раньше
        здесь было «Нажмите «Создать» ещё раз», а заказ на новую точку без
        связи оформить было нельзя вовсе.
      */
      if (isRetryableError(e)) {
        const input = shopInput(photoUrlRef.current);
        const saved = await useShopQueue.getState().add(input, input.photoUrl ? undefined : photo?.uri, ownerId);
        if (saved) {
          leaving();
          router.back();
          notify.info(t("Нет связи — магазин сохранён на телефоне и уйдёт сам. Заказ на него можно оформить уже сейчас.", "Aloqa yo'q — do'kon telefonda saqlandi va o'zi yuboriladi. Unga buyurtmani hozir rasmiylashtirish mumkin."));
          return;
        }
        // Не записалось на диск (нет места) — форма остаётся, и сказано это окном, а не тостом.
        Alert.alert(
          t("Магазин НЕ сохранён", "Do'kon SAQLANMADI"),
          t("На телефоне нет места. Освободите место и нажмите «Создать» ещё раз — повтор не создаст второй магазин.", "Telefonda joy yo'q. Joy bo'shating va «Yaratish»ni yana bosing — ikkinchi do'kon yaratilmaydi."),
        );
        return;
      }
      notify.error(errorText(e));
    },
  });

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
        <PressableScale onPress={() => askPhoto(t("Фото магазина", "Do'kon rasmi"), uri => { loadPhoto(uri).catch(() => { /* сказано в useNewPhoto */ }); })} haptic="light">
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
        <Button variant="primary" size="lg" fullWidth loading={mutation.isPending} disabled={mutation.isPending || !form.name.trim()}
          onPress={() => mutation.mutate()}>
          {t("Создать магазин", "Do'kon yaratish")}
        </Button>
        </FadeInItem>
      </ScrollView>
    </KeyboardSpace>
  );
}
