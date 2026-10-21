// Warehouse Pro — GPS v2 (cold palette, Card, Badge, FadeInItem)
import { useState, useEffect, useRef } from "react";
import { View, Text, Switch, ScrollView, RefreshControl, Pressable } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withTiming, cancelAnimation } from "react-native-reanimated";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { batteryPercent } from "../../src/lib/battery";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { Feather } from "@expo/vector-icons";
import { saveLocation } from "../../src/api";
import { Card, Button, Badge } from "../../src/components/ui";
import { Typography, Spacing, Radii, Gradients, ThemeColors, soft } from "../../src/theme";
import { useThemeColors, useThemeStore } from "../../src/store/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LocationDisclosure } from "../../src/components/LocationDisclosure";
import { FadeInItem } from "../../src/components/Animated";
import { startBackgroundTracking, stopBackgroundTracking, bufferLocation } from "../../src/backgroundLocation";
import { useT, useLang } from "../../src/i18n";
import { useAuthStore } from "../../src/store/auth";

/**
 * Запасной опрос — только для телефонов, где не дали фоновую геолокацию.
 *
 * Пять минут, а не две: это принудительная съёмка, она идёт даже когда агент
 * никуда не двигался, и каждая такая съёмка стоит батареи. Там, где система
 * следит сама, этот таймер не запускается вовсе.
 */
const FALLBACK_TRACK_MS = 5 * 60 * 1000;

type GpsState = "idle" | "locating" | "success" | "error";

function AccuracyBar({ accuracy, colors }: { accuracy: number; colors: ThemeColors }) {
  const t = useT();
  const level = accuracy < 10 ? 4 : accuracy < 50 ? 3 : accuracy < 200 ? 2 : 1;
  const color = level === 4 ? colors.status.success : level === 3 ? colors.status.info : level === 2 ? colors.status.warning : colors.status.danger;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {[1, 2, 3, 4].map(i => (
        <View key={i} style={{ width: 6, height: 12, borderRadius: 3, backgroundColor: i <= level ? color : colors.bg.elevated }} />
      ))}
      <Text style={{ fontSize: Typography.size.xs, marginLeft: 4, fontFamily: Typography.fontMedium, color }}>
        {accuracy < 10 ? t("Отличный", "A'lo") : accuracy < 50 ? t("Хороший", "Yaxshi") : accuracy < 200 ? t("Нормальный", "O'rtacha") : t("Слабый", "Kuchsiz")} {t("сигнал", "signal")}
      </Text>
    </View>
  );
}

const AUTO_TRACK_KEY = "gps_auto_track";

export default function GpsScreen() {
  const router = useRouter();
  /*
    ask=1 — сюда привёл первый выезд курьера за день (lib/gps-nudge): окно
    согласия открывается само, если слежение ещё не включено. Включает его
    по-прежнему только «Разрешаю» в этом окне.
  */
  const { ask } = useLocalSearchParams<{ ask?: string }>();
  const isCourier = useAuthStore(s => s.user?.role) === "courier";
  const { isDark } = useThemeStore();
  const colors = useThemeColors();
  const t = useT();
  const lang = useLang();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<GpsState>("idle");
  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  // Код ошибки, а не текст: слово подбирается при отрисовке на текущем языке,
  // и locate() не зависит от t — иначе смена языка перезапускала бы слежение.
  const [error, setError] = useState<"" | "permission" | "gps" | "offline">("");
  const [autoTrack, setAutoTrack] = useState(false);
  // Фоновое слежение не дали — почему: показывается под переключателем.
  // Хранится причина, а не текст: слово подбирается при отрисовке на текущем языке.
  const [trackNotice, setTrackNotice] = useState("");
  const [askConsent, setAskConsent] = useState(false);
  const [lastSent, setLastSent] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isLocating = useRef(false);
  const spin = useSharedValue(0);

  /*
    Восстановление после перезапуска — только если разрешение ещё живо.

    Прежде трекинг включался по сохранённому признаку безоговорочно. Если
    человек тем временем отозвал доступ к геолокации в настройках телефона,
    приложение при следующем запуске молча просило разрешение снова —
    системным окном, без всякого разъяснения. Это ровно тот случай, который
    правило Google и запрещает: окно говорит «разрешить доступ», а о том, что
    след увидит начальник, не говорит ничего.

    Теперь так: разрешение на месте — продолжаем молча, человек согласие уже
    давал. Разрешения нет — трекинг остаётся выключенным, и когда человек
    включит его сам, он снова увидит раскрытие.
  */
  // Пока флаг не дочитан с диска, ни писать его, ни трогать задачу нельзя:
  // первый рендер видел autoTrack=false, снимал системную задачу и записывал
  // «false», а через сотни миллисекунд восстановление включало всё заново.
  // Убитый в этом окне процесс оставлял слежение выключенным молча.
  const hydrated = useRef(false);
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(AUTO_TRACK_KEY).then(async v => {
      const granted = v === "true" && (await Location.getBackgroundPermissionsAsync()).status === "granted";
      hydrated.current = true;
      if (granted) setAutoTrack(true);
      setRestored(true);
    });
  }, []);

  // Окно согласия по приходу с выезда — только когда признак дочитан: иначе
  // спросили бы того, у кого слежение уже идёт. Ответ (любой) снимает
  // параметр, чтобы возврат на вкладку не открывал окно снова.
  const askOnArrival = ask === "1" && restored && !autoTrack;
  const dismissAsk = () => { if (ask) router.setParams({ ask: undefined }); };

  useEffect(() => { if (hydrated.current) AsyncStorage.setItem(AUTO_TRACK_KEY, String(autoTrack)); }, [autoTrack]);

  const locate = async () => {
    if (isLocating.current) return;
    isLocating.current = true;
    setState("locating");
    setError("");

    let { status } = await Location.getForegroundPermissionsAsync();
    if (status === "undetermined") ({ status } = await Location.requestForegroundPermissionsAsync());
    if (status !== "granted") {
      setError("permission");
      setState("error");
      isLocating.current = false;
      return;
    }

    /**
     * Снять точку и отправить — это два разных дела, и падают они по разным
     * причинам.
     *
     * Раньше оба были под одним catch с текстом «Не удалось определить
     * местоположение. Проверьте GPS». Координаты к тому мигу уже получены и
     * показаны на экране, а виноватой названа спутниковая связь: агент лез
     * чинить GPS, когда сломана сеть.
     *
     * Хуже: снятая точка при обрыве связи пропадала совсем. Рядом лежит
     * буфер, сделанный для фоновых точек ровно на этот случай, — им и
     * пользуемся. Дыру в маршруте потом нечем восстановить.
     */
    try {
      let c: { lat: number; lng: number; accuracy: number; mocked: boolean };
      let batteryPct: number | undefined;

      try {
        const [pos, battery] = await Promise.all([
          Promise.race([
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error("GPS timeout")), 15_000)),
          ]),
          batteryPercent(),
        ]);
        c = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? 999, mocked: pos.mocked === true };
        batteryPct = battery;
      } catch {
        // Вот здесь виноват действительно GPS: координат нет.
        setError("gps");
        setState("error");
        setLastSent(null);
        return;
      }

      setCoords(c);

      try {
        await saveLocation(c.lat, c.lng, c.accuracy, batteryPct, undefined, c.mocked);
        setState("success");
        setLastSent(new Date());
      } catch {
        // Координаты есть, не дошла отправка. Точку в буфер, а не в мусор.
        await bufferLocation({
          lat: c.lat,
          lng: c.lng,
          accuracy: c.accuracy,
          batteryLevel: batteryPct,
          recordedAt: new Date().toISOString(),
          mocked: c.mocked,
        });
        setError("offline");
        setState("error");
        setLastSent(null);
      }
    } finally {
      isLocating.current = false;
    }
  };

  /* ═════════════════════════════════════════════════════════════════════════
     Точку снимает КТО-ТО ОДИН.

     ── Что было ─────────────────────────────────────────────────────────────

     При включённом трекинге работали сразу два источника:

       • системная задача (backgroundLocation): отдаёт точку, когда агент
         сдвинулся на 50 метров, и не чаще раза в две минуты;
       • свой таймер в экране: раз в пять минут будил приёмник НЕЗАВИСИМО от
         того, двигался человек или нет.

     Второй и сажал батарею. Агент сидит в магазине, обедает или стоит в
     пробке — телефон всё равно каждые пять минут берёт свежую точку, ту же
     самую, что и в прошлый раз. Система в это время уже знает, где телефон,
     и отдала бы это даром.

     ── Как теперь ───────────────────────────────────────────────────────────

     Если системная задача запустилась — своего таймера нет вовсе: она
     работает и когда приложение свёрнуто, и когда открыто. Таймер остаётся
     ЗАПАСНЫМ ходом и включается только там, где разрешения на фоновую
     геолокацию не дали: без него у такого агента следа не будет совсем.
     ═════════════════════════════════════════════════════════════════════════ */
  useEffect(() => {
    if (!autoTrack) {
      if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
      if (hydrated.current) stopBackgroundTracking();
      // Пометка про «только на экране» без слежения не нужна — снять в
      // продолжении, а не синхронно (см. ниже).
      void Promise.resolve().then(() => setTrackNotice(""));
      return;
    }

    let cancelled = false;
    // Первую точку — сразу: человек включил трекинг и должен увидеть, что он
    // работает, а не ждать первого шага или пяти минут.
    void locate();

    // Пометка ставится в продолжении промиса, не синхронно в эффекте:
    // синхронный setState здесь — лишний рендер, и линтер его не пропускает.
    startBackgroundTracking().then(result => {
      if (cancelled) return;
      if (result.success) { setTrackNotice(""); return; }
      if (__DEV__) console.log("Background location not started:", result.reason);
      setTrackNotice(result.reason || "failed");
      // Запасной ход — только когда система следить отказалась.
      intervalRef.current = setInterval(locate, FALLBACK_TRACK_MS);
    });

    return () => {
      cancelled = true;
      if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
    };
  }, [autoTrack]);

  useEffect(() => {
    if (state === "locating") spin.value = withRepeat(withTiming(1, { duration: 1000 }), -1, false);
    else cancelAnimation(spin);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const errorText = error === "permission"
    ? t("Доступ к геолокации запрещён. Разрешите в настройках.", "Joylashuvga ruxsat yo'q. Sozlamalardan ruxsat bering.")
    : error === "gps"
      ? t("Не удалось определить местоположение. Проверьте, включён ли GPS.", "Joylashuv aniqlanmadi. GPS yoqilganini tekshiring.")
      : error === "offline"
        ? t("Точка снята, но не отправлена — нет связи. Она сохранена и уйдёт сама, когда связь появится.", "Nuqta olindi, lekin yuborilmadi — aloqa yo'q. U saqlandi va aloqa paydo bo'lganda o'zi ketadi.")
        : "";

  const trackNoticeText = !trackNotice ? ""
    : trackNotice === "background_unavailable_in_expo_go"
      ? t("В Expo Go на iPhone фоновое слежение недоступно — точки уходят, пока экран открыт. В установленном приложении работает в фоне.", "iPhone'da Expo Go'da fon kuzatuvi ishlamaydi — nuqtalar ekran ochiq paytda ketadi. O'rnatilgan ilovada fonda ishlaydi.")
      : trackNotice === "background_permission_denied"
        ? t("Фоновая геолокация не разрешена — точки уходят, пока экран открыт. Разрешите «Всегда» в настройках.", "Fonda joylashuvga ruxsat yo'q — nuqtalar ekran ochiq paytda ketadi. Sozlamalarda «Har doim»ga ruxsat bering.")
        : t("Фоновое слежение не запустилось — точки уходят, пока экран открыт.", "Fon kuzatuvi ishga tushmadi — nuqtalar ekran ochiq paytda ketadi.");

  const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }));

  const handleRefresh = async () => { setRefreshing(true); await locate(); setRefreshing(false); };

  const statusMeta = {
    idle: { icon: "navigation" as const, gradient: true, text: t("Нажмите кнопку, чтобы поделиться геолокацией", "Joylashuvni yuborish uchun tugmani bosing"), color: colors.text.secondary },
    locating: { icon: "loader" as const, gradient: true, text: t("Определяем местоположение…", "Joylashuv aniqlanmoqda…"), color: colors.text.secondary },
    success: { icon: "check" as const, gradient: false, text: t("Геолокация успешно отправлена", "Joylashuv yuborildi"), color: colors.status.success },
    error: { icon: "alert-triangle" as const, gradient: false, text: errorText, color: colors.status.danger },
  }[state];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      {/* Своя шапка, как у остальных экранов: навигаторная на iOS показывала имя маршрута «gps». */}
      <View style={{ paddingTop: insets.top + 8, paddingBottom: 12, paddingHorizontal: Spacing.lg, backgroundColor: colors.bg.secondary, flexDirection: "row", alignItems: "center", gap: Spacing.md, ...soft(isDark).raisedSm }}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("Назад", "Orqaga")}
          style={{ width: 36, height: 36, borderRadius: Radii.lg, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.card, ...soft(isDark).raisedSm }}>
          <Feather name="arrow-left" size={18} color={colors.text.primary} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xxl, color: colors.text.primary }}>{t("Геолокация", "Geolokatsiya")}</Text>
          <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.secondary, marginTop: 2 }}>{isCourier
            ? t("точки уходят сами, пока включено слежение", "kuzatuv yoqilganda nuqtalar o'zi ketadi")
            : t("координаты уходят сами при визите", "koordinatalar tashrifda o'zi ketadi")}</Text>
        </View>
      </View>
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: Spacing.base, paddingBottom: insets.bottom + 100, gap: Spacing.sm }}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent.primary} />}
    >
      {/* Status card */}
      <FadeInItem delay={0}>
        <Card style={{ alignItems: "center", paddingVertical: Spacing["2xl"] }}>
          {statusMeta.gradient ? (
            <LinearGradient colors={Gradients.primarySoft} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 84, height: 84, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", marginBottom: Spacing.md }}>
              <Animated.View style={state === "locating" ? spinStyle : undefined}>
                <Feather name={statusMeta.icon} size={32} color={colors.brand.primaryLight} />
              </Animated.View>
            </LinearGradient>
          ) : (
            <View style={{ width: 84, height: 84, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", marginBottom: Spacing.md, backgroundColor: state === "success" ? colors.status.successDim : colors.status.dangerDim }}>
              <Feather name={statusMeta.icon} size={32} color={statusMeta.color} />
            </View>
          )}
          <Text style={{ fontSize: Typography.size.base, fontFamily: Typography.fontMedium, textAlign: "center", lineHeight: 22, paddingHorizontal: Spacing.base, color: statusMeta.color }}>{statusMeta.text}</Text>

          {coords && state === "success" && (
            <View style={{ marginTop: Spacing.md, alignItems: "center", gap: Spacing.sm }}>
              <Text style={{ fontSize: Typography.size.sm, fontFamily: Typography.fontMono, color: colors.text.secondary, letterSpacing: 0.5 }}>{coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}</Text>
              <AccuracyBar accuracy={coords.accuracy} colors={colors} />
            </View>
          )}
        </Card>
      </FadeInItem>

      {/* Manual share button */}
      <FadeInItem delay={40}>
        <Button variant="primary" size="lg" fullWidth icon={state === "locating" ? undefined : "map-pin"} loading={state === "locating"} onPress={locate} disabled={state === "locating"}>
          {state === "locating" ? t("Определяем…", "Aniqlanmoqda…") : t("Поделиться геолокацией", "Joylashuvni yuborish")}
        </Button>
      </FadeInItem>

      {/* Auto-tracking toggle */}
      <FadeInItem delay={80}>
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
            <View style={{ width: 40, height: 40, borderRadius: Radii.md, backgroundColor: colors.brand.primaryDim, alignItems: "center", justifyContent: "center" }}>
              <Feather name="repeat" size={18} color={colors.brand.primaryLight} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: Typography.size.base, fontFamily: Typography.fontSemibold, color: colors.text.primary }}>{t("Авто-слежение", "Avto-kuzatuv")}</Text>
              {/*
                Подпись говорит, как оно работает НА САМОМ ДЕЛЕ.

                «Каждые 2 минуты» было неправдой в обе стороны: стоящий на
                месте агент слал точку раз в пять минут своим таймером, а
                идущий — по сдвигу на 50 метров. И главное, из «каждые две
                минуты» человек делает вывод, что телефон всё время что-то
                считает, — а он молчит, пока агент не двинулся. Это и есть
                причина, по которой батарея не садится.
              */}
              <Text style={{ fontSize: Typography.size.sm, color: colors.text.muted, marginTop: 2 }}>
                {t("Отправка при перемещении, не чаще раза в 2 минуты", "Harakatlanganda yuboriladi, 2 daqiqada bir martadan ko'p emas")}
              </Text>
            </View>
            {/*
              Включение идёт через раскрытие, выключение — сразу.

              Правило Google Play: заметное разъяснение ДО системного запроса
              разрешения, и согласие отдельным действием. Системное окно
              говорит «разрешить доступ к местоположению» и НЕ говорит, что
              след увидит начальник, — а человек соглашается именно на это.

              Выключение спрашивать не о чем: отказаться от слежки можно без
              объяснений и мгновенно.
            */}
            <Switch
              value={autoTrack}
              onValueChange={v => {
                Haptics.selectionAsync();
                if (v) setAskConsent(true);
                else setAutoTrack(false);
              }}
              trackColor={{ false: colors.bg.elevated, true: colors.brand.primary }}
              thumbColor="#fff"
            />
          </View>
          {autoTrack && (
            <View style={{ marginTop: Spacing.md, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: colors.border.subtle, gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Badge variant={trackNotice ? "warning" : "success"}>{trackNoticeText ? t("Слежение только на экране", "Kuzatuv faqat ekranda") : t("Авто-слежение активно", "Avto-kuzatuv yoqilgan")}</Badge>
              </View>
              {trackNoticeText ? (
                <Text testID="track-notice" style={{ fontSize: Typography.size.xs, color: colors.text.secondary, lineHeight: 16 }}>{trackNoticeText}</Text>
              ) : null}
            </View>
          )}
        </Card>
      </FadeInItem>

      <LocationDisclosure
        visible={askConsent || askOnArrival}
        onAccept={() => { setAskConsent(false); setAutoTrack(true); dismissAsk(); }}
        /* Отказ ничего не включает и ни к чему не ведёт: трекинг остаётся
           выключенным, экран работает как работал. */
        onDecline={() => { setAskConsent(false); dismissAsk(); }}
      />

      {/* Last sent */}
      {lastSent && (
        <FadeInItem delay={100}>
          <Card style={{ alignItems: "center", paddingVertical: Spacing.lg }}>
            <Text style={{ fontSize: Typography.size.xs, fontFamily: Typography.fontBold, color: colors.text.muted, letterSpacing: 1.5, marginBottom: 4 }}>{t("ПОСЛЕДНЯЯ ОТПРАВКА", "OXIRGI YUBORISH")}</Text>
            <Text style={{ fontSize: Typography.size["2xl"], color: colors.text.primary, fontVariant: ["tabular-nums"], fontFamily: Typography.fontMono }}>
              {lastSent.toLocaleTimeString(lang === "uz" ? "uz-Latn-UZ" : "ru", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </Text>
            {coords && (
              <Text style={{ fontSize: Typography.size.xs, color: colors.text.muted, marginTop: 4, fontFamily: Typography.fontMono }}>
                {coords.lat.toFixed(5)}° N, {coords.lng.toFixed(5)}° E · ±{Math.round(coords.accuracy)} {t("м", "m")}
              </Text>
            )}
          </Card>
        </FadeInItem>
      )}

      {/* Info */}
      <FadeInItem delay={120}>
        <Card variant="accent">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
            <Feather name="info" size={15} color={colors.brand.primaryLight} />
            <Text style={{ fontSize: Typography.size.sm, fontFamily: Typography.fontSemibold, color: colors.text.primary }}>{t("Как это работает", "Bu qanday ishlaydi")}</Text>
          </View>
          <Text style={{ fontSize: Typography.size.sm, color: colors.text.secondary, lineHeight: 20 }}>
            {isCourier
              ? t("Ваш путь видят руководитель, супервайзер и диспетчер (оператор) — на карте развоза. Магазин видит только примерное время приезда, ни карты, ни пути. Это помогает строить маршрут и подтверждать доставки.",
                  "Yo'lingizni rahbar, supervayzer va dispetcher (operator) yetkazish xaritasida ko'radi. Do'kon faqat taxminiy yetib kelish vaqtini ko'radi — xarita ham, yo'l ham ko'rinmaydi. Bu marshrut tuzish va yetkazishni tasdiqlashga yordam beradi.")
              : t("Ваши координаты будут видны супервайзеру на карте. Это помогает планировать маршруты и подтверждать посещения магазинов.", "Koordinatalaringiz supervayzerga xaritada ko'rinadi. Bu marshrutlarni rejalashtirish va do'kon tashriflarini tasdiqlashga yordam beradi.")}
          </Text>
        </Card>
      </FadeInItem>
    </ScrollView>
    </View>
  );
}
