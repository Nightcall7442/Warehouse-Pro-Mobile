// Warehouse Pro — анкета нового магазина.
import React, { useState } from "react";
import { Alert, ScrollView } from "react-native";
import { router } from "expo-router";
import type { CreateShopInput } from "../../src/api";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { BottomBar } from "../../src/components/kit/BottomBar";
import { MiniButton } from "../../src/components/kit/MiniButton";
import { TopBar } from "../../src/components/kit/TopBar";
import { ShopFields } from "../../src/components/shop/ShopFields";
import { ShopPhotoField } from "../../src/components/shop/ShopPhotoField";
import { ShopPointField } from "../../src/components/shop/ShopPointField";
import { useCloseScreen } from "../../src/hooks/useCloseScreen";
import { useLeaveGuard } from "../../src/hooks/useLeaveGuard";
import { useNewPhoto } from "../../src/hooks/useNewPhoto";
import { useShopPoint } from "../../src/hooks/useShopPoint";
import { useT } from "../../src/i18n";
import { errorText } from "../../src/lib/error-text";
import { haptic } from "../../src/lib/haptics";
import { ownerOrThrow } from "../../src/lib/offline-guard";
import { askPhoto } from "../../src/lib/pick-photo";
import { whyWaiting } from "../../src/lib/send-error";
import { EMPTY_SHOP, changedIn, type ShopForm } from "../../src/lib/shop-input";
import { uuidv4 } from "../../src/lib/uuid";
import { useShopQueue } from "../../src/store/shop-queue";
import { useThemeColors } from "../../src/store/theme";
import { notify } from "../../src/store/toast";
import { Spacing } from "../../src/theme";

/** Сколько ждать ответа у прилавка. Дальше магазин уходит без человека, а заказ на него можно оформлять сразу. */
const PATIENCE_MS = 8_000;

export default function NewShopScreen() {
  const colors = useThemeColors();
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

  const named = form.name.trim() !== "";
  return (
    <KeyboardSpace style={{ backgroundColor: colors.bg.primary }}>
      {/* Набранное сторожит useLeaveGuard — и от стрелки, и от системной «назад». */}
      <TopBar title={t("Новый магазин", "Yangi do'kon")} onBack={() => router.back()} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: Spacing.lg, paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: Spacing.xxl }} showsVerticalScrollIndicator={false}
        // Первое касание при открытой клавиатуре иначе уходит на её закрытие: «Создать» жали дважды.
        keyboardShouldPersistTaps="handled">
        <ShopPhotoField photo={photo} onPick={() => askPhoto(t("Фото магазина", "Do'kon rasmi"), uri => { void loadPhoto(uri); })} onClear={clearPhoto} />
        <ShopFields value={form} onChange={patch => setForm(f => ({ ...f, ...patch }))} point={<ShopPointField place={place} />}
          nameHint={named ? null : t("Остальное можно дописать потом", "Qolganini keyin yozsa ham bo'ladi")} />
      </ScrollView>
      <BottomBar>
        <MiniButton testID="shop-create" tone="solid" grow height={52} busy={state !== "filling"} disabled={!named} style={named ? undefined : { opacity: 0.45 }} label={t("Создать магазин", "Do'kon yaratish")} onPress={() => { void create(); }} />
      </BottomBar>
    </KeyboardSpace>
  );
}
