/**
 * «Слежение»: кто где сейчас. Вкладка супервайзера и карта команды директора.
 *
 * Карта — только тем, кому сервер отдаёт местоположения (supervisorQuery):
 * остальных уводим на главную до запроса, а не показываем отказ сервера.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, View } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import type { WebView } from "react-native-webview";
import { getAgentLocations } from "../../src/api";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { Group, RowsSkeleton } from "../../src/components/kit/Group";
import { Segmented } from "../../src/components/kit/Segmented";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { BarButton, TopBar } from "../../src/components/kit/TopBar";
import { StaleNote } from "../../src/components/StaleNote";
import { MapCard } from "../../src/components/tracking/MapCard";
import { PersonCell } from "../../src/components/tracking/PersonCell";
import { centerOnAgent, fitAllMarkers } from "../../src/components/YandexMapView";
import { useContentWidth } from "../../src/hooks/useContentWidth";
import { useHardwareBack } from "../../src/hooks/useHardwareBack";
import { useNow } from "../../src/hooks/useNow";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useScreenFocused } from "../../src/hooks/useScreenFocused";
import { useVisitors } from "../../src/hooks/useVisitors";
import { useT } from "../../src/i18n";
import { errorText } from "../../src/lib/error-text";
import { markWords, peopleOnMap, type OnMap } from "../../src/lib/people-on-map";
import { shopTile } from "../../src/lib/shop-avatar";
import { canSeeAgentMap, isTabVisible } from "../../src/lib/tabs";
import { useAuthStore } from "../../src/store/auth";
import { useThemeColors } from "../../src/store/theme";
import { Spacing } from "../../src/theme";

const KEYS = [["agentLocations"], ["visitors"]];
type Who = "all" | "on" | "off";

export default function TrackingScreen({ over }: { /** Открыт поверх другого экрана, а не вкладкой: нужна стрелка назад. */ over?: boolean }) {
  const router = useRouter();
  const width = useContentWidth();
  const colors = useThemeColors();
  const t = useT();
  const map = useRef<WebView>(null);
  const list = useRef<FlatList<OnMap>>(null);
  // Со страницы сотрудника карта открывается сразу на нём.
  const asked = Number(useLocalSearchParams<{ agent?: string }>().agent) || null;
  const [selectedId, setSelectedId] = useState<number | null>(asked);
  const [who, setWho] = useState<Who>("all");
  const [big, setBig] = useState(false);
  useHardwareBack(big, () => setBig(false));

  const role = useAuthStore(s => s.user?.role);
  const allowed = canSeeAgentMap(role);

  // Опрос — только пока экран открыт. Вкладки не размонтируются: однажды открыв
  // карту, супервайзер получал запрос каждые 15 секунд до конца дня — и с
  // телефоном в кармане: 240 запросов в час на мобильном трафике.
  const focused = useScreenFocused();
  const now = useNow(30_000, focused);
  const { data: points, isLoading, isError, isFetching, error, dataUpdatedAt, refetch } = useQuery({
    queryKey: ["agentLocations"],
    queryFn: getAgentLocations,
    refetchInterval: focused ? 15_000 : false,
    retry: 2,
    enabled: allowed,
  });
  const { data: staff } = useVisitors(allowed);
  const { control } = usePullQueries(KEYS);

  // Пока точки не приехали, про людей нечего сказать: «за сутки ни одной точки» было бы неправдой.
  const people = useMemo(() => (points ? peopleOnMap(staff, points, now) : []), [staff, points, now]);
  const shown = useMemo(() => (who === "all" ? people : people.filter(p => (p.seen?.online === true) === (who === "on"))), [people, who]);
  const online = people.filter(p => p.seen?.online).length;
  const nameOf = useCallback((p: OnMap) => p.name ?? t(`Сотрудник #${p.id}`, `Xodim #${p.id}`), [t]);

  // Цвет метки — тот же, что у человека в списке; пропавший серый.
  const markers = useMemo(() => people.flatMap(p => (p.place ? [{
    id: p.id, lat: p.place.lat, lng: p.place.lng, label: nameOf(p), note: markWords(p, now, t),
    color: p.seen?.online ? shopTile(p.id)[0] : colors.text.muted, online: p.seen?.online,
  }] : [])), [people, now, colors.text.muted, nameOf, t]);

  /** До кого долистать список, когда он нарисуется. */
  const wanted = useRef(asked);
  useEffect(() => {
    const index = wanted.current === null ? -1 : shown.findIndex(p => p.id === wanted.current);
    if (index < 0) return;
    wanted.current = null;
    list.current?.scrollToIndex({ index, viewPosition: 0.3, animated: true });
  }, [shown, selectedId]);

  const pick = useCallback((p: OnMap) => {
    setSelectedId(was => (was === p.id ? null : p.id));
    if (p.place) centerOnAgent(map, p.place.lat, p.place.lng);
  }, []);
  // Нажали на метку — человек находится и в списке, каким бы ни был отбор.
  const onMarker = useCallback((id: number) => { wanted.current = id; setWho("all"); setSelectedId(id); }, []);
  // Страница сотрудника — продолжение «Команды»: у супервайзера её нет.
  const hasPage = isTabVisible("team", role);
  const onPage = useCallback((id: number) => router.push(`/team/${id}`), [router]);

  const last = shown.length - 1;
  const renderItem = useCallback(({ item, index }: { item: OnMap; index: number }) => (
    <PersonCell person={item} name={nameOf(item)} now={now} open={item.id === selectedId} first={index === 0} last={index === last} onPick={pick} onPage={hasPage ? onPage : undefined} />
  ), [nameOf, now, selectedId, last, pick, hasPage, onPage]);

  // Роль ещё читается с диска — ждём: уводили на главную и тех, кому карта положена.
  if (!role) return null;
  if (!allowed) return <Redirect href="/" />;

  const much = (n: number) => (points ? ` · ${n}` : "");
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Слежение", "Kuzatuv")} onBack={over ? () => router.back() : undefined}
        right={points ? <BarButton testID="show-all" icon="users" label={t("Показать на карте всех", "Hammasini xaritada ko'rsatish")} onPress={() => fitAllMarkers(map)} /> : undefined} />

      {isError && !points ? (
        <Group style={{ marginHorizontal: Spacing.lg }}>
          <EmptyNote icon="wifi-off" tone="amber" title={t("Не удалось узнать, кто где", "Kim qayerdaligini bilib bo'lmadi")} text={errorText(error)} action={isFetching ? t("Загружаю…", "Yuklanmoqda…") : t("Повторить", "Qayta urinish")} onAction={() => { void refetch(); }} />
        </Group>
      ) : <>
        {/* Обновление сорвалось, а карта уже есть — она остаётся, со временем последнего ответа. */}
        {isError ? <View style={{ marginHorizontal: Spacing.lg, marginBottom: Spacing.sm }}><StaleNote at={dataUpdatedAt} /></View> : null}
        <MapCard ref={map} markers={markers} focusId={asked ?? undefined} height={Math.round(width * 0.7)} big={big} onBig={setBig} onMarker={onMarker} />
        <View style={big ? { display: "none" } : { flex: 1 }}>
          <View style={{ paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}>
            <Segmented<Who> testID="tracking-who" label={t("Кого показать", "Kimni ko'rsatish")} value={who} onChange={setWho} items={[
              { key: "all", label: t(`Все${much(people.length)}`, `Hammasi${much(people.length)}`) },
              { key: "on", label: t(`На связи${much(online)}`, `Aloqada${much(online)}`) },
              { key: "off", label: t(`Молчат${much(people.length - online)}`, `Jim${much(people.length - online)}`) },
            ]} />
          </View>
          <FlatList
            ref={list} data={shown} renderItem={renderItem} refreshControl={control} showsVerticalScrollIndicator={false}
            // Ключ — человек, а не точка: у точки номер новый каждые две минуты, и строка пересоздавалась под пальцем.
            keyExtractor={p => String(p.id)}
            onScrollToIndexFailed={({ index, averageItemLength }) => list.current?.scrollToOffset({ offset: index * averageItemLength, animated: true })}
            contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: SCREEN_END }}
            ListEmptyComponent={
              isLoading ? <RowsSkeleton count={4} lead={44} />
              : !points ? null
              : <Group><EmptyNote compact icon="users" title={
                  people.length === 0 ? t("Сотрудников пока нет", "Hozircha xodimlar yo'q") : who === "on" ? t("Сейчас никого нет на связи", "Hozir aloqada hech kim yo'q") : t("Все на связи", "Hamma aloqada")
                } /></Group>
            }
          />
        </View>
      </>}
    </View>
  );
}
