// Warehouse Pro — анкета нового магазина.
import React, { useState } from "react";
import { ScrollView } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import type { CreateShopInput } from "../../src/api";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { BottomBar } from "../../src/components/kit/BottomBar";
import { MiniButton } from "../../src/components/kit/MiniButton";
import { TopBar } from "../../src/components/kit/TopBar";
import { RefusalNote } from "../../src/components/RefusalNote";
import { ShopFields } from "../../src/components/shop/ShopFields";
import { ShopPhotoField } from "../../src/components/shop/ShopPhotoField";
import { ShopPointField } from "../../src/components/shop/ShopPointField";
import { useCloseScreen } from "../../src/hooks/useCloseScreen";
import { useLeaveGuard } from "../../src/hooks/useLeaveGuard";
import { useNewPhoto } from "../../src/hooks/useNewPhoto";
import { useShopPoint } from "../../src/hooks/useShopPoint";
import { useT } from "../../src/i18n";
import { ask } from "../../src/lib/ask";
import { errorText } from "../../src/lib/error-text";
import { haptic } from "../../src/lib/haptics";
import { photoNow } from "../../src/lib/keep-photo";
import { ownerOrThrow } from "../../src/lib/offline-guard";
import { askPhoto } from "../../src/lib/pick-photo";
import { isHere } from "../../src/lib/queue-owner";
import { whyWaiting } from "../../src/lib/send-error";
import { EMPTY_SHOP, changedIn, formOf, type ShopForm } from "../../src/lib/shop-input";
import { uuidv4 } from "../../src/lib/uuid";
import { useAuthStore } from "../../src/store/auth";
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
  const { fix } = useLocalSearchParams<{ fix?: string }>();
  const userId = useAuthStore(s => s.user?.id);
  /*
    «Исправить» у магазина, который сервер не принял. Ключ прежний, поэтому в
    очереди он встаёт на своё место, а заказы на него остаются при нём.
  */
  const [fixing] = useState(() => (fix ? useShopQueue.getState().shops.find(s => String(s.localId) === fix && isHere(s, userId)) : undefined));
  const [start] = useState(() => {
    const { photoUrl, gpsLat, gpsLng } = fixing?.input ?? {};
    const uri = fixing?.photoUri ? photoNow(fixing.photoUri) : photoUrl;
    return { form: fixing ? formOf(fixing.input) : EMPTY_SHOP, photo: uri ? { uri, url: photoUrl } : null, point: gpsLat && gpsLng ? { gpsLat, gpsLng } : null };
  });
  /** Почему сервер не принял — висит, пока не отправят снова. */
  const [refusal, setRefusal] = useState(fixing?.error || null);
  const [form, setForm] = useState<ShopForm>(start.form);
  const { photo, load: loadPhoto, clear: clearPhoto } = useNewPhoto(start.photo);
  const place = useShopPoint(start.point);
  // Одна анкета — один магазин — один ключ: ответ потерялся, нажали «Создать»
  // ещё раз — сервер узнает его по ключу и второго не заведёт.
  const [idempotencyKey] = useState(() => fixing?.input.idempotencyKey ?? uuidv4());
  /** saved — лежит на телефоне и уходит: терять при уходе с экрана уже нечего. */
  const [state, setState] = useState<"filling" | "sending" | "saved">("filling");

  const filled = changedIn(EMPTY_SHOP, form);
  // Точка GPS тоже считается: её получают, стоя у витрины, и потерять её обиднее прочего.
  const leaving = useLeaveGuard(state !== "saved" && (Object.keys(changedIn(start.form, form)).length > 0 || photo?.uri !== start.photo?.uri || place.point !== start.point));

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
    setRefusal(outcome.result === "refused" ? outcome.why : null);
    if (outcome.result === "refused") { notify.error(outcome.why); return; }
    ask(
      t("Магазин НЕ сохранён", "Do'kon SAQLANMADI"),
      t("На телефоне нет места. Освободите место и нажмите «Создать» ещё раз — повтор не создаст второй магазин.", "Telefonda joy yo'q. Joy bo'shating va «Yaratish»ni yana bosing — ikkinchi do'kon yaratilmaydi."),
    );
  };

  const named = form.name.trim() !== "";
  return (
    <KeyboardSpace style={{ backgroundColor: colors.bg.primary }}>
      {/* Набранное сторожит useLeaveGuard — и от стрелки, и от системной «назад». */}
      <TopBar title={fixing ? t("Исправить магазин", "Do'konni tuzatish") : t("Новый магазин", "Yangi do'kon")} onBack={() => router.back()} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: Spacing.lg, paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: Spacing.xxl }} showsVerticalScrollIndicator={false}
        // Первое касание при открытой клавиатуре иначе уходит на её закрытие: «Создать» жали дважды.
        keyboardShouldPersistTaps="handled">
        <RefusalNote why={refusal} />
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
