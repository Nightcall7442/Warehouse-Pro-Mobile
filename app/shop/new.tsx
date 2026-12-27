// Warehouse Pro — анкета нового магазина.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import type { CreateShopInput } from "../../src/api";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { BottomBar } from "../../src/components/kit/BottomBar";
import { MiniButton } from "../../src/components/kit/MiniButton";
import { TopBar } from "../../src/components/kit/TopBar";
import { RefusalNote } from "../../src/components/RefusalNote";
import { ShopFields } from "../../src/components/shop/ShopFields";
import { ShopPhotoField } from "../../src/components/shop/ShopPhotoField";
import { ShopPointField } from "../../src/components/shop/ShopPointField";
import { useAutoDraft } from "../../src/hooks/useAutoDraft";
import { useCloseScreen } from "../../src/hooks/useCloseScreen";
import { useLeaveGuard } from "../../src/hooks/useLeaveGuard";
import { useNewPhoto } from "../../src/hooks/useNewPhoto";
import { useShopPoint } from "../../src/hooks/useShopPoint";
import { useBroughtBack, useWorkAtHand } from "../../src/hooks/useWorkAtHand";
import { useT } from "../../src/i18n";
import { ask } from "../../src/lib/ask";
import { errorText } from "../../src/lib/error-text";
import { haptic } from "../../src/lib/haptics";
import { photoNow } from "../../src/lib/keep-photo";
import { sayAllIsHere } from "../../src/lib/last-place";
import { handShop } from "../../src/lib/made-shop";
import { ownerOrThrow } from "../../src/lib/offline-guard";
import { askPhoto } from "../../src/lib/pick-photo";
import { isHere } from "../../src/lib/queue-owner";
import { whyWaiting } from "../../src/lib/send-error";
import { EMPTY_SHOP, changedIn, formOf, type ShopDraft, type ShopForm } from "../../src/lib/shop-input";
import { clearUserDraft, loadUserDraft, shopDraftSlot } from "../../src/lib/user-draft";
import { uuidv4 } from "../../src/lib/uuid";
import { useAuthStore } from "../../src/store/auth";
import { useShopQueue, type PendingShop } from "../../src/store/shop-queue";
import { useThemeColors } from "../../src/store/theme";
import { notify } from "../../src/store/toast";
import { Spacing } from "../../src/theme";

/** Сколько ждать ответа у прилавка. Дальше магазин уходит без человека, а заказ на него можно оформлять сразу. */
const PATIENCE_MS = 8_000;

// Одна анкета — один магазин — один ключ: ответ потерялся, нажали «Создать» ещё
// раз — сервер узнает его по ключу и второго не заведёт.
const blank = (): ShopDraft => ({ form: EMPTY_SHOP, photo: null, point: null, key: uuidv4() });

/** Записанная анкета — обратно в форму: папку со снимком iPhone после обновления программы переносит. */
const opened = (draft: ShopDraft): ShopDraft => ({ ...draft, photo: draft.photo && { ...draft.photo, uri: photoNow(draft.photo.uri) } });

function refusedShop({ input, photoUri }: PendingShop): ShopDraft {
  const { photoUrl, gpsLat, gpsLng } = input;
  const uri = photoUri ? photoNow(photoUri) : photoUrl;
  return { form: formOf(input), photo: uri ? { uri, url: photoUrl } : null, point: gpsLat && gpsLng ? { gpsLat, gpsLng } : null, key: input.idempotencyKey };
}

/**
 * С чего начинается анкета: пустая, отвергнутая сервером, недописанная или та,
 * на которой телефон закрыл приложение.
 *
 * Фото магазина снимает камера телефона — поверх нас, и телефон с малой памятью
 * закрывает приложение, пока человек снимает. Он возвращался на главную: ни
 * названия, ни места, ни снимка, и заказ на новую точку не оформить.
 */
export default function NewShopScreen() {
  const t = useT();
  // resume — приложение открылось заново из камеры (components/AutoSync); order — магазин заводят ради заказа.
  const { fix, resume, order } = useLocalSearchParams<{ fix?: string; resume?: string; order?: string }>();
  const userId = useAuthStore(s => s.user?.id);
  // Чья анкета, до закрытия не меняется: после 401 она ждёт возвращения хозяина, а не сменщика.
  const [ownerId] = useState(userId);
  /*
    «Исправить» у магазина, который сервер не принял. Ключ прежний, поэтому в
    очереди он встаёт на своё место, а заказы на него остаются при нём.
  */
  const [fixing] = useState(() => (fix ? useShopQueue.getState().shops.find(s => String(s.localId) === fix && isHere(s, userId)) : undefined));
  const [refused] = useState(() => (fixing ? refusedShop(fixing) : null));
  const was = useBroughtBack<ShopDraft>();
  const [start, setStart] = useState<ShopDraft>(() => (was ? opened(was) : refused ?? blank()));

  useEffect(() => {
    if (fixing || was) return;
    let left = false;
    const slot = shopDraftSlot(ownerId);
    void loadUserDraft<ShopDraft>(slot).then(draft => {
      if (left || !draft?.form) return;
      const proceed = () => setStart(opened(draft));
      if (resume) {
        proceed();
        sayAllIsHere();
        return;
      }
      const name = draft.form.name.trim();
      ask(
        t("Продолжить анкету?", "Anketani davom ettirasizmi?"),
        name ? t(`Магазин «${name}» остался незаконченным.`, `«${name}» do'koni tugallanmay qolgan.`) : t("Новый магазин остался незаконченным.", "Yangi do'kon tugallanmay qolgan."),
        [
          { text: t("Начать заново", "Yangidan boshlash"), style: "cancel", onPress: () => { void clearUserDraft(slot); } },
          { text: t("Продолжить", "Davom etish"), onPress: proceed },
        ],
      );
    });
    return () => { left = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- спрашивается один раз, при открытии
  }, []);

  return <NewShopForm key={start.key} start={start} fixing={fixing} kept={refused} ownerId={ownerId} forOrder={order !== undefined} />;
}

/** kept — отвергнутый уже лежит в очереди; недописанный — только здесь, и потерять можно его весь. */
function NewShopForm({ start, fixing, kept, ownerId: author, forOrder }: { start: ShopDraft; fixing?: PendingShop; kept: ShopDraft | null; ownerId?: number; forOrder: boolean }) {
  const colors = useThemeColors();
  const t = useT();
  const close = useCloseScreen();
  // Ушёл, не дождавшись ответа, — заказ уже выбирает магазин сам, и подменять его нельзя.
  const here = useRef(false);
  useFocusEffect(useCallback(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []));
  /** Почему сервер не принял — висит, пока не отправят снова. */
  const [refusal, setRefusal] = useState(fixing?.error || null);
  const [form, setForm] = useState<ShopForm>(start.form);
  const { photo, load: loadPhoto, clear: clearPhoto } = useNewPhoto(start.photo);
  const place = useShopPoint(start.point);
  /** saved — лежит на телефоне и уходит: терять при уходе с экрана уже нечего. */
  const [state, setState] = useState<"filling" | "sending" | "saved">("filling");

  const filled = changedIn(EMPTY_SHOP, form);
  // Точка GPS тоже считается: её получают, стоя у витрины, и потерять её обиднее прочего.
  const dirty = Object.keys(changedIn(kept?.form ?? EMPTY_SHOP, form)).length > 0 || photo?.uri !== kept?.photo?.uri || place.point !== (kept?.point ?? null);
  const slot = useMemo(() => (fixing ? null : shopDraftSlot(author)), [fixing, author]);
  const draft = useMemo<ShopDraft | null>(
    () => (dirty ? { form, photo: photo && { uri: photo.uri, url: photo.url }, point: place.point, key: start.key } : null),
    [dirty, form, photo, place.point, start.key],
  );
  const autoDraft = useAutoDraft(slot, draft, dirty);
  useWorkAtHand(state !== "filling" ? null : draft ?? undefined);
  const leaving = useLeaveGuard(state !== "saved" && dirty, undefined, autoDraft.sent);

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
      gpsLat: place.point?.gpsLat, gpsLng: place.point?.gpsLng, idempotencyKey: start.key,
    };
    const outcome = await useShopQueue.getState().submit(input, photo?.uri, ownerId, { patience: PATIENCE_MS, onSaved: () => { setState("saved"); autoDraft.sent(); } });

    if (outcome.result === "sent" || outcome.result === "waiting") {
      const id = outcome.result === "sent" ? outcome.value.id : useShopQueue.getState().shops.find(s => s.input.idempotencyKey === start.key)?.localId;
      if (forOrder && here.current && id !== undefined) handShop({ ...input, id });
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
    autoDraft.back();
    haptic("error");
    setRefusal(outcome.result === "refused" ? outcome.why : null);
    if (outcome.result === "refused") { notify.error(outcome.why); return; }
    ask(
      t("Магазин НЕ сохранён", "Do'kon SAQLANMADI"),
      t("На телефоне нет места. Освободите место и нажмите «Создать» ещё раз — повтор не создаст второй магазин.", "Telefonda joy yo'q. Joy bo'shating va «Yaratish»ni yana bosing — ikkinchi do'kon yaratilmaydi."),
    );
  };

  const named = form.name.trim() !== "";
  const pickPhoto = () => askPhoto(t("Фото магазина", "Do'kon rasmi"), uri => { void loadPhoto(uri); }, slot && author != null ? { ownerId: author, shop: true } : undefined);
  return (
    <KeyboardSpace style={{ backgroundColor: colors.bg.primary }}>
      {/* Набранное сторожит useLeaveGuard — и от стрелки, и от системной «назад». */}
      <TopBar title={fixing ? t("Исправить магазин", "Do'konni tuzatish") : t("Новый магазин", "Yangi do'kon")} onBack={() => router.back()} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: Spacing.lg, paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: Spacing.xxl }} showsVerticalScrollIndicator={false}
        // Первое касание при открытой клавиатуре иначе уходит на её закрытие: «Создать» жали дважды.
        keyboardShouldPersistTaps="handled">
        <RefusalNote why={refusal} />
        <ShopPhotoField photo={photo} onPick={pickPhoto} onClear={clearPhoto} />
        <ShopFields value={form} onChange={patch => setForm(f => ({ ...f, ...patch }))} point={<ShopPointField place={place} />}
          nameHint={named ? null : t("Остальное можно дописать потом", "Qolganini keyin yozsa ham bo'ladi")} />
      </ScrollView>
      <BottomBar>
        <MiniButton testID="shop-create" tone="solid" grow height={52} busy={state !== "filling"} disabled={!named} style={named ? undefined : { opacity: 0.45 }} label={t("Создать магазин", "Do'kon yaratish")} onPress={() => { void create(); }} />
      </BottomBar>
    </KeyboardSpace>
  );
}
