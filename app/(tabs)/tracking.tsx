// Warehouse Pro — «Слежение»: кто где сейчас
import React, { useCallback, useMemo, useRef, useState } from "react";
import { FlatList, Text, TouchableOpacity, View } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import Feather from "@expo/vector-icons/Feather";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { WebView } from "react-native-webview";
import { getAgentLocations, getAgentsList } from "../../src/api";
import { useThemeColors, useThemeStore } from "../../src/store/theme";
import { Typography, Spacing, Radii, KpiColors, BOTTOM_TAB_HEIGHT, soft } from "../../src/theme";
import { Card, Badge } from "../../src/components/ui";
import { BarButton, TopBar } from "../../src/components/kit/TopBar";
import { ShimmerSkeleton, PressableScale } from "../../src/components/Animated";
import { StaleNote } from "../../src/components/StaleNote";
import YandexMapView, { centerOnAgent, fitAllMarkers } from "../../src/components/YandexMapView";
import { useContentWidth } from "../../src/hooks/useContentWidth";
import { useNow } from "../../src/hooks/useNow";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useScreenFocused } from "../../src/hooks/useScreenFocused";
import { useT } from "../../src/i18n";
import { errorText } from "../../src/lib/error-text";
import { agoWords, markWords, peopleOnMap, type OnMap } from "../../src/lib/people-on-map";
import { canSeeAgentMap } from "../../src/lib/tabs";
import { useAuthStore } from "../../src/store/auth";

const KEYS = [["agentLocations"], ["agentsList"]];

export default function TrackingScreen({ over }: { /** Открыт поверх другого экрана, а не вкладкой: нужна стрелка назад. */ over?: boolean }) {
  const router = useRouter();
  const isDark = useThemeStore(s => s.isDark);
  const width = useContentWidth();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const t = useT();
  const map = useRef<WebView>(null);
  // Со страницы сотрудника карта открывается сразу на нём.
  const asked = Number(useLocalSearchParams<{ agent?: string }>().agent) || null;
  const [selectedId, setSelectedId] = useState<number | null>(asked);

  /*
    Карта — только тем, кому сервер отдаёт местоположения (agent.getLocations
    на supervisorQuery: владелец и супервайзер). Вкладки у оператора нет, но
    экран открывался карточкой «Трекинг» на главной и прямым адресом — и
    показывал отказ сервера. Остальных уводим на главную ДО запроса, как
    «Долги магазинов» (canSeeDebtors).
  */
  const role = useAuthStore(s => s.user?.role);
  const allowed = canSeeAgentMap(role);

  /*
    Опрос идёт, только пока экран открыт.

    Вкладки не размонтируются: один раз открыв «Трекинг», супервайзер получал
    запрос каждые 15 секунд до конца дня — и на других вкладках, и с телефоном
    в кармане. Это 240 запросов в час к карте, которую никто не смотрит: на
    тарифе с оплатой за мегабайты видно в счёте, на дешёвом аппарате — в
    проценте заряда к обеду.
  */
  const focused = useScreenFocused();
  const now = useNow(30_000, focused);
  const { data: points, isLoading, isError, error, dataUpdatedAt, refetch } = useQuery({
    queryKey: ["agentLocations"],
    queryFn: getAgentLocations,
    refetchInterval: focused ? 15_000 : false,
    retry: 2,
    enabled: allowed,
  });
  const { data: agents } = useQuery({ queryKey: ["agentsList"], queryFn: getAgentsList, enabled: allowed });
  const { control } = usePullQueries(KEYS);

  // Пока точки не приехали, про людей нечего сказать: «за сутки ни одной точки» было бы неправдой.
  const people = useMemo(() => (points ? peopleOnMap(agents, points, now) : []), [agents, points, now]);
  const nameOf = useCallback((p: OnMap) => p.name ?? t(`Агент #${p.id}`, `Agent #${p.id}`), [t]);
  const online = people.filter(p => p.seen?.online).length;
  const selected = people.find(p => p.id === selectedId);

  const markers = useMemo(() => people.flatMap(p => (p.place ? [{
    id: p.id,
    lat: p.place.lat,
    lng: p.place.lng,
    label: nameOf(p),
    note: markWords(p, now, t),
    color: p.seen?.online ? KpiColors.teal : colors.text.muted,
    online: p.seen?.online,
  }] : [])), [people, now, colors.text.muted, nameOf, t]);

  const pick = useCallback((p: OnMap) => {
    setSelectedId(p.id);
    if (p.place) centerOnAgent(map, p.place.lat, p.place.lng);
  }, []);
  const fitAll = useCallback(() => fitAllMarkers(map), []);

  // Роль ещё читается с диска — ждём: уводили на главную и тех, кому карта положена.
  if (!role) return null;
  if (!allowed) return <Redirect href="/" />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Слежение", "Kuzatuv")} onBack={over ? () => router.back() : undefined} right={<BarButton icon="maximize-2" label={t("Показать всех", "Hammasini ko'rsatish")} onPress={fitAll} />} />

      <View style={{ flexDirection: "row", gap: Spacing.sm, marginHorizontal: Spacing.lg, marginTop: Spacing.md }}>
        {/* «ОНЛАЙН» и «НЕ В СЕТИ» — одно и то же понятие, написанное на двух
            языках, и стояли они рядом как пара. Оборот один на весь экран. */}
        {[
          { key: "on", label: t("НА СВЯЗИ", "ALOQADA"), value: online, color: colors.status.success },
          { key: "off", label: t("НЕ НА СВЯЗИ", "ALOQADA EMAS"), value: people.length - online, color: colors.status.warning },
          { key: "all", label: t("ВСЕГО", "JAMI"), value: people.length, color: colors.accent.primary },
        ].map(k => (
          <Card key={k.key} style={{ flex: 1, alignItems: "center", padding: Spacing.md }}>
            <Text testID={`count-${k.key}`} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.xl, color: k.color, fontVariant: ["tabular-nums"] }}>{points ? k.value : "—"}</Text>
            <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.xs, color: colors.text.tertiary, letterSpacing: 0.5, marginTop: 2 }}>{k.label}</Text>
          </Card>
        ))}
      </View>

      {/* Обновление сорвалось, а карта уже есть — она остаётся, со временем последнего ответа. */}
      {isError && points ? <View style={{ marginHorizontal: Spacing.lg }}><StaleNote at={dataUpdatedAt} /></View> : null}

      <View style={{ height: width * 0.7, backgroundColor: colors.bg.elevated, marginHorizontal: Spacing.lg, marginTop: Spacing.md, borderRadius: Radii.lg, overflow: "hidden", ...soft(isDark).raised }}>
        {isError && !points ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: Spacing.lg }}>
            <Feather name="wifi-off" size={28} color={colors.text.muted} />
            <Text style={{ textAlign: "center", fontFamily: Typography.fontMedium, color: colors.text.secondary }}>{errorText(error)}</Text>
            <PressableScale onPress={() => { void refetch(); }} haptic="light" style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: Spacing.lg, backgroundColor: colors.accent.primary, borderRadius: Radii.md }}>
              <Text style={{ color: colors.brand.ink, fontFamily: Typography.fontMedium }}>{t("Повторить", "Qayta urinish")}</Text>
            </PressableScale>
          </View>
        ) : (
          <YandexMapView ref={map} markers={markers} focusId={asked ?? undefined} onMarkerPress={setSelectedId} style={{ width: "100%", height: "100%" }} />
        )}
        <TouchableOpacity onPress={fitAll} hitSlop={6} accessibilityLabel={t("Показать всех", "Hammasini ko'rsatish")}
          // Сверху: внизу справа — знак Яндекс Карт, закрывать его нельзя.
          style={{ position: "absolute", top: 12, right: 12, backgroundColor: colors.bg.card, borderRadius: Radii.full, padding: 10, ...soft(isDark).raised }}>
          <Feather name="crosshair" size={18} color={colors.accent.primary} />
        </TouchableOpacity>
      </View>

      {selected ? (
        <Card style={{ marginHorizontal: Spacing.lg, marginTop: Spacing.sm, padding: Spacing.md, flexDirection: "row", alignItems: "center", gap: 10, borderColor: colors.accent.primary + "40", borderWidth: 1 }}>
          <Face name={nameOf(selected)} online={selected.seen?.online === true} size={32} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, color: colors.text.primary }}>{nameOf(selected)}</Text>
            <State person={selected} now={now} full />
          </View>
          <TouchableOpacity onPress={() => setSelectedId(null)} hitSlop={12} accessibilityLabel={t("Закрыть", "Yopish")} style={{ padding: 4 }}>
            <Feather name="x" size={16} color={colors.text.tertiary} />
          </TouchableOpacity>
        </Card>
      ) : null}

      <FlatList
        data={people}
        // Ключ — человек, а не точка: у точки номер новый каждые две минуты, и строка пересоздавалась под пальцем.
        keyExtractor={p => String(p.id)}
        /*
          Панель вкладок стоит поверх экрана (position: absolute), места под
          себя навигатор не резервирует, и отбить низ обязан каждый экран сам.
          Отбито было 24 точки против примерно 80 занятых: супервайзер
          долистывал список до конца и не мог нажать на последнего агента —
          карточка наполовину под плашкой, касание уходило в кнопку вкладки.
        */
        contentContainerStyle={{ padding: Spacing.lg, paddingBottom: insets.bottom + BOTTOM_TAB_HEIGHT + Spacing.lg }}
        refreshControl={control}
        ListEmptyComponent={isLoading ? (
          <View style={{ gap: 8 }}>{[1, 2, 3].map(i => <ShimmerSkeleton key={i} height={56} radius={Radii.lg} />)}</View>
        ) : points ? (
          <View style={{ alignItems: "center", paddingTop: 40, gap: 8 }}>
            <Feather name="map-pin" size={28} color={colors.text.muted} />
            <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.base, color: colors.text.secondary }}>{t("Агентов пока нет", "Hozircha agentlar yo'q")}</Text>
          </View>
        ) : null}
        renderItem={({ item: p }) => {
          const open = selectedId === p.id;
          return (
            <PressableScale onPress={() => pick(p)} haptic="light" style={{ marginBottom: 8 }}>
              <Card style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, ...(open ? soft(isDark).raisedSm : soft(isDark).inset) }}>
                <Face name={nameOf(p)} online={p.seen?.online === true} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.text.primary }} numberOfLines={1}>{nameOf(p)}</Text>
                  <State person={p} now={now} />
                </View>
                <Feather name={open ? "chevron-down" : "chevron-right"} size={16} color={colors.text.tertiary} />
              </Card>
            </PressableScale>
          );
        }}
      />
    </View>
  );
}

function Face({ name, online, size }: { name: string; online: boolean; size: number }) {
  const colors = useThemeColors();
  return (
    <View style={{ width: size, height: size, borderRadius: Radii.full, backgroundColor: online ? colors.status.success : colors.text.tertiary, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#ffffff", fontFamily: Typography.fontBold, fontSize: Typography.size.sm }}>{name.charAt(0).toUpperCase()}</Text>
    </View>
  );
}

/** Когда человек отзывался и что с телефоном. full — в карточке выбранного, там есть место. */
function State({ person: p, now, full }: { person: OnMap; now: number; full?: boolean }) {
  const colors = useThemeColors();
  const t = useT();
  const small = { fontFamily: Typography.fontMedium, fontSize: Typography.size.xs, color: colors.text.tertiary } as const;
  if (!p.seen) return (
    <View style={{ marginTop: 2 }}>
      <Badge>{t("за сутки ни одной точки", "bir kunda birorta nuqta yo'q")}</Badge>
      {full ? <Text style={{ ...small, marginTop: 4, lineHeight: 16 }}>{t("Возможно, у человека выключено авто-слежение или телефон не разрешает его.", "Ehtimol, avto-kuzatuv o'chirilgan yoki telefon unga ruxsat bermayapti.")}</Text> : null}
    </View>
  );
  const { battery, online, at } = p.seen;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 2 }}>
      <Badge variant={online ? "success" : "warning"}>{online ? t("На связи", "Aloqada") : agoWords(at, now, t)}</Badge>
      {online ? <Text style={small}>{agoWords(at, now, t)}</Text> : null}
      {battery !== null ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
          <Feather name="battery" size={13} color={battery >= 50 ? colors.status.success : battery >= 20 ? colors.status.warning : colors.status.danger} />
          <Text style={small}>{battery}%</Text>
        </View>
      ) : null}
      {full && p.place?.accuracy ? <Text style={small}>±{Math.round(p.place.accuracy)} {t("м", "m")}</Text> : null}
      {p.mocked ? <Badge variant="danger">{t("точка подменена", "nuqta almashtirilgan")}</Badge> : null}
    </View>
  );
}
