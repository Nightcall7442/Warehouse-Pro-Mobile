// Warehouse Pro — «Геолокация»: отправить, где я, и включить слежение
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Badge, Button, Card } from "../../src/components/ui";
import { LocationDisclosure } from "../../src/components/LocationDisclosure";
import { Typography, Spacing, Radii, soft } from "../../src/theme";
import { useThemeColors, useThemeStore } from "../../src/store/theme";
import type { TrackStatus } from "../../src/store/tracking";
import { useGps, type Shared } from "../../src/hooks/useGps";
import { usePullRefresh } from "../../src/hooks/usePullRefresh";
import { clock, dayKey, dayMonth } from "../../src/lib/dates";
import { errorText } from "../../src/lib/error-text";
import { haptic } from "../../src/lib/haptics";
import { openAppSettings, openLocationSwitch } from "../../src/lib/outside";
import { plural } from "../../src/lib/plural";
import { useLang, useT } from "../../src/i18n";

type Translate = (ru: string, uz: string) => string;
/** Одно состояние словами и дорога туда, где его исправляют. */
interface Said { tone: "success" | "warning" | "danger" | "default"; title: string; text?: string; fix?: { label: string; run: () => void } }

const toSettings = (t: Translate) => ({ label: t("Открыть настройки", "Sozlamalarni ochish"), run: openAppSettings });
const toSwitch = (t: Translate) => ({ label: t("Включить геолокацию", "Geolokatsiyani yoqish"), run: () => { void openLocationSwitch(); } });

/** Что вышло из «Поделиться». Виноватым называется тот, кто виноват: раньше на сломанную сеть отвечали «проверьте GPS». */
function sharedWords(shared: Shared, t: Translate): Said {
  switch (shared.state) {
    case "idle": return { tone: "default", title: t("Нажмите кнопку, чтобы отправить, где вы сейчас", "Hozir qayerdaligingizni yuborish uchun tugmani bosing") };
    case "looking": return { tone: "default", title: t("Определяем местоположение…", "Joylashuv aniqlanmoqda…") };
    case "sent": return { tone: "success", title: t("Геолокация отправлена", "Joylashuv yuborildi") };
    case "kept": return {
      tone: "warning", title: t("Точка сохранена в телефоне и уйдёт сама", "Nuqta telefonda saqlandi va o'zi ketadi"),
      text: shared.problem ? errorText(shared.problem) : t("Сначала уходят накопленные, эта — следом за ними.", "Avval to'planganlari ketadi, bu — ulardan keyin."),
    };
    case "refused": return { tone: "danger", title: t("Сервер не принял точку", "Server nuqtani qabul qilmadi"), text: errorText(shared.problem) };
    case "none": break;
  }
  if (shared.why === "permission") return { tone: "danger", title: t("Доступ к геолокации запрещён", "Joylashuvga ruxsat yo'q"), text: t("Разрешите его в настройках телефона.", "Telefon sozlamalarida ruxsat bering."), fix: toSettings(t) };
  if (shared.why === "service") return { tone: "danger", title: t("Геолокация выключена в самом телефоне", "Geolokatsiya telefonning o'zida o'chirilgan"), fix: toSwitch(t) };
  return { tone: "danger", title: t("Не удалось определить местоположение", "Joylashuv aniqlanmadi"), text: t("Под крышей телефон часто не видит спутники — выйдите наружу и попробуйте ещё раз.", "Tom ostida telefon ko'pincha sun'iy yo'ldoshlarni ko'rmaydi — tashqariga chiqib, qayta urinib ko'ring.") };
}

/** Как слежение идёт на самом деле, а не как стоит переключатель. */
function trackWords(status: TrackStatus | null, t: Translate): Said {
  if (!status) return { tone: "default", title: t("Включаем…", "Yoqilmoqda…") };
  switch (status.trouble) {
    case "permission": return { tone: "danger", title: t("Слежение стоит", "Kuzatuv to'xtagan"), text: t("Телефон не разрешает программе знать, где вы.", "Telefon dasturga qayerdaligingizni bilishga ruxsat bermayapti."), fix: toSettings(t) };
    case "service": return { tone: "danger", title: t("Слежение стоит", "Kuzatuv to'xtagan"), text: t("Геолокация выключена в самом телефоне.", "Geolokatsiya telefonning o'zida o'chirilgan."), fix: toSwitch(t) };
    case "expo_go": return { tone: "warning", title: t("Слежение только при открытой программе", "Kuzatuv faqat dastur ochiqligida"), text: t("В Expo Go на iPhone точки уходят раз в пять минут, пока программа открыта. В установленном приложении слежение работает и в фоне.", "iPhone'dagi Expo Go'da nuqtalar dastur ochiq paytda besh daqiqada bir ketadi. O'rnatilgan ilovada kuzatuv fonda ham ishlaydi.") };
    case "failed": return { tone: "warning", title: t("Слежение только при открытой программе", "Kuzatuv faqat dastur ochiqligida"), text: t("Телефон не дал следить в фоне — точка уходит раз в пять минут, пока программа открыта.", "Telefon fonda kuzatishga ruxsat bermadi — nuqta dastur ochiq paytda besh daqiqada bir ketadi.") };
  }
  if (!status.always) return { tone: "warning", title: t("Слежение идёт, пока программу не закрыли", "Kuzatuv dastur yopilguncha ishlaydi"), text: t("Чтобы след не прерывался, выберите в настройках «Разрешить всегда».", "Yo'l uzilmasligi uchun sozlamalarda «Har doim ruxsat»ni tanlang."), fix: toSettings(t) };
  return { tone: "success", title: t("Слежение работает", "Kuzatuv ishlayapti") };
}

function Accuracy({ metres }: { metres: number }) {
  const t = useT();
  const colors = useThemeColors();
  const [level, color, word] =
    metres < 10 ? [4, colors.status.success, t("отличная", "a'lo")] as const
    : metres < 50 ? [3, colors.status.info, t("хорошая", "yaxshi")] as const
    : metres < 200 ? [2, colors.status.warning, t("средняя", "o'rtacha")] as const
    : [1, colors.status.danger, t("слабая", "past")] as const;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {[1, 2, 3, 4].map(i => <View key={i} style={{ width: 6, height: 12, borderRadius: 3, backgroundColor: i <= level ? color : colors.bg.elevated }} />)}
      <Text style={{ marginLeft: 4, fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.secondary }}>
        {t(`точность ${word}, ±${Math.round(metres)} м`, `aniqlik ${word}, ±${Math.round(metres)} m`)}
      </Text>
    </View>
  );
}

function FixButton({ fix }: { fix: NonNullable<Said["fix"]> }) {
  const colors = useThemeColors();
  return (
    <Pressable onPress={fix.run} accessibilityRole="button" style={{ minHeight: 44, alignSelf: "flex-start", justifyContent: "center" }}>
      <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.accent.primary }}>{fix.label}</Text>
    </Pressable>
  );
}

export default function GpsScreen() {
  const router = useRouter();
  const { isDark } = useThemeStore();
  const colors = useThemeColors();
  const t = useT();
  const lang = useLang();
  const insets = useSafeAreaInsets();
  const { wants, status, shared, waiting, lastAt, share, turn } = useGps();
  const { control } = usePullRefresh(share);
  const [askConsent, setAskConsent] = useState(false);

  const looking = shared.state === "looking";
  const said = sharedWords(shared, t);
  const track = trackWords(status, t);
  const ink = said.tone === "default" ? colors.text.secondary : colors.status[`${said.tone}Ink`];
  const at = lastAt === null ? null : new Date(lastAt);
  const lastWords = at && (dayKey(at) === dayKey(new Date()) ? clock(at.toISOString()) : `${dayMonth(at, lang)}, ${clock(at.toISOString())}`);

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
          <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.secondary, marginTop: 2 }}>{t("при визите точка уходит сама", "tashrifda nuqta o'zi ketadi")}</Text>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: Spacing.base, paddingBottom: insets.bottom + 100, gap: Spacing.sm }}
        showsVerticalScrollIndicator={false}
        refreshControl={control}
      >
        <Card style={{ alignItems: "center", paddingVertical: Spacing["2xl"], gap: Spacing.sm }}>
          <View style={{ width: 84, height: 84, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", marginBottom: Spacing.xs, backgroundColor: said.tone === "default" ? colors.brand.primaryDim : colors.status[`${said.tone}Dim`] }}>
            {looking ? <ActivityIndicator size="large" color={colors.accent.primary} />
              : <Feather name={said.tone === "success" ? "check" : said.tone === "default" ? "navigation" : said.tone === "warning" ? "clock" : "alert-triangle"} size={32} color={said.tone === "default" ? colors.accent.primary : ink} />}
          </View>
          <Text testID="gps-said" style={{ textAlign: "center", fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, lineHeight: 22, color: ink }}>{said.title}</Text>
          {said.text ? <Text style={{ textAlign: "center", fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 19, color: colors.text.secondary }}>{said.text}</Text> : null}
          {"point" in shared ? <Accuracy metres={shared.point.accuracy} /> : null}
          {said.fix ? <View style={{ alignSelf: "center" }}><FixButton fix={said.fix} /></View> : null}
        </Card>

        <Button variant="primary" size="lg" fullWidth icon={looking ? undefined : "map-pin"} loading={looking} onPress={share} disabled={looking}>
          {looking ? t("Определяем…", "Aniqlanmoqda…") : t("Поделиться геолокацией", "Joylashuvni yuborish")}
        </Button>

        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
            <View style={{ width: 40, height: 40, borderRadius: Radii.md, backgroundColor: colors.brand.primaryDim, alignItems: "center", justifyContent: "center" }}>
              <Feather name="repeat" size={18} color={colors.accent.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: Typography.size.base, fontFamily: Typography.fontSemibold, color: colors.text.primary }}>{t("Авто-слежение", "Avto-kuzatuv")}</Text>
              <Text style={{ fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.tertiary, marginTop: 2 }}>
                {Platform.OS === "ios"
                  ? t("точка, когда вы перемещаетесь, не чаще раза в 2 минуты", "siz harakatlanganda nuqta, 2 daqiqada bir martadan ko'p emas")
                  : t("в пути — точка раз в 2 минуты, на месте — раз в 10", "yo'lda — 2 daqiqada bir nuqta, joyida — 10 daqiqada")}
              </Text>
            </View>
            {/*
              Включение идёт через раскрытие, выключение — сразу.

              Правило Google Play: заметное разъяснение ДО системного запроса
              разрешения, и согласие отдельным действием. Системное окно
              говорит «разрешить доступ к местоположению» и НЕ говорит, что
              след увидит начальник, — а человек соглашается именно на это.
              Отказаться от слежки можно без объяснений и мгновенно.
            */}
            <Switch
              testID="gps-track"
              value={wants === true}
              disabled={wants === null}
              onValueChange={v => {
                haptic("selection");
                if (v) setAskConsent(true);
                else void turn(false);
              }}
              trackColor={{ false: colors.bg.elevated, true: colors.brand.primary }}
              thumbColor="#ffffff"
            />
          </View>
          {wants ? (
            <View style={{ marginTop: Spacing.md, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: colors.border.subtle, gap: 8 }}>
              <Badge variant={track.tone}>{track.title}</Badge>
              {track.text ? <Text testID="track-notice" style={{ fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{track.text}</Text> : null}
              {track.fix ? <FixButton fix={track.fix} /> : null}
            </View>
          ) : null}
        </Card>

        {lastWords || waiting > 0 ? (
          <Card style={{ gap: Spacing.sm }}>
            {lastWords ? (
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: Spacing.md }}>
                <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.base, color: colors.text.secondary }}>{t("Последняя точка", "Oxirgi nuqta")}</Text>
                <Text testID="gps-last" style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{lastWords}</Text>
              </View>
            ) : null}
            {waiting > 0 ? (
              <Text testID="gps-waiting" style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 19, color: colors.status.warningInk }}>
                {t(`Не отправлено: ${waiting} ${plural(waiting, "точка", "точки", "точек")}. Отправится само, когда появится связь.`, `Yuborilmagan: ${waiting} ta nuqta. Aloqa paydo bo'lganda o'zi ketadi.`)}
              </Text>
            ) : null}
          </Card>
        ) : null}

        <Card variant="accent">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
            <Feather name="info" size={15} color={colors.accent.primary} />
            <Text style={{ fontSize: Typography.size.sm, fontFamily: Typography.fontSemibold, color: colors.text.primary }}>{t("Кто это видит", "Buni kim ko'radi")}</Text>
          </View>
          <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.secondary, lineHeight: 20 }}>
            {t("Точки видят супервайзер и руководитель на карте. По ним подтверждаются визиты: были ли вы у магазина.", "Nuqtalarni supervayzer va rahbar xaritada ko'radi. Ular bilan tashriflar tasdiqlanadi: do'kon oldida bo'lganmisiz.")}
          </Text>
        </Card>
      </ScrollView>

      <LocationDisclosure
        visible={askConsent}
        onAccept={() => { setAskConsent(false); void turn(true); }}
        // Отказ ничего не включает и ни к чему не ведёт.
        onDecline={() => setAskConsent(false)}
      />
    </View>
  );
}
