/** Уведомления: что приходило и куда ведёт — толчок на телефон смахнут, а список останется. */
import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  getNotifications, getNotificationCounts, markNotificationRead, markAllNotificationsRead,
  type AppNotification,
} from "../src/api";
import { EmptyNote } from "../src/components/kit/EmptyNote";
import { GroupedCell, RowsSkeleton } from "../src/components/kit/Group";
import { Segmented } from "../src/components/kit/Segmented";
import { SCREEN_END } from "../src/components/kit/sizes";
import { BarButton, TopBar } from "../src/components/kit/TopBar";
import { NoticeCell } from "../src/components/NoticeCell";
import { DayHead } from "../src/components/orders/DayHead";
import { StaleNote } from "../src/components/StaleNote";
import { usePullQueries } from "../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../src/hooks/useRefreshOnFocus";
import { useScrollBar } from "../src/hooks/useScrollBar";
import { useScrollTopOnChange } from "../src/hooks/useScrollTopOnChange";
import { useT } from "../src/i18n";
import { errorText } from "../src/lib/error-text";
import { noticeRows, placeOf, type NoticeRow } from "../src/lib/notices";
import { openPlace } from "../src/lib/open-place";
import { useAuthStore } from "../src/store/auth";
import { useThemeColors } from "../src/store/theme";
import { notify } from "../src/store/toast";
import { Spacing } from "../src/theme";

type Page = { items: AppNotification[]; hasMore: boolean };
const KEYS = [["notifications"], ["notificationCounts"]] as const;

export default function NotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const t = useT();
  const qc = useQueryClient();
  const role = useAuthStore(s => s.user?.role);
  const listRef = useRef<Animated.FlatList<NoticeRow>>(null);
  const { y, onScroll } = useScrollBar();
  const [view, setView] = useState<"all" | "unread">("all");
  const unreadOnly = view === "unread";
  const { control } = usePullQueries(KEYS);
  useRefreshOnFocus(KEYS);
  useScrollTopOnChange(listRef, [view]);

  const { data, isError, error, dataUpdatedAt, hasNextPage, isFetchingNextPage, fetchNextPage, refetch } = useInfiniteQuery({
    queryKey: ["notifications", unreadOnly],
    queryFn: ({ pageParam }) => getNotifications({ unreadOnly, cursor: pageParam }),
    initialPageParam: undefined as number | undefined,
    // По номеру самой старой записи, а не по времени: уведомление всей смене
    // пишется одной пачкой в одну секунду, и на границе страницы оно терялось бы.
    getNextPageParam: (last) => (last.hasMore ? last.items[last.items.length - 1]?.id : undefined),
    retry: false,
  });
  // Не пришло — «Всё прочитано» не говорим: неизвестно.
  const { data: counts } = useQuery({ queryKey: ["notificationCounts"], queryFn: getNotificationCounts, retry: false });
  const unread = counts?.unread ?? 0;

  /** Строка тускнеет сразу: вернулся к списку — видно, что уже открывал. */
  const setRead = (which: (n: AppNotification) => boolean) => qc.setQueriesData<InfiniteData<Page>>({ queryKey: ["notifications"] }, old =>
    old && { ...old, pages: old.pages.map(p => ({ ...p, items: p.items.map(n => (which(n) ? { ...n, isRead: true } : n)) })) });

  const markOne = useMutation({
    mutationFn: (id: number) => markNotificationRead(id),
    onMutate: (id) => setRead(n => n.id === id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notificationCounts"] }),
    // Молча: нажимали, чтобы открыть, а не чтобы отметить. Список скажет правду сам.
    onError: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const markAll = useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onSuccess: () => {
      setRead(() => true);
      for (const queryKey of KEYS) void qc.invalidateQueries({ queryKey });
      notify.success(t("Всё прочитано", "Hammasi o'qildi"));
    },
    onError: (e) => notify.error(errorText(e)),
  });

  const rows = useMemo(() => noticeRows(data?.pages.flatMap(p => p.items) ?? []), [data]);

  const routeFor = (n: AppNotification) => placeOf(n.link, role);
  // Прочитанным помечает нажатие, а не пролистывание: пробежал глазами — ещё не прочитал.
  const open = (n: AppNotification) => {
    if (!n.isRead) markOne.mutate(n.id);
    const to = routeFor(n);
    if (to) openPlace(to);
  };

  const card = (n: AppNotification) => {
    const goes = routeFor(n) !== null;
    return <NoticeCell notice={n} goes={goes} onPress={goes || !n.isRead ? () => open(n) : undefined} />;
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar
        title={t("Уведомления", "Bildirishnomalar")} y={y} onBack={() => router.back()}
        right={unread === 0 ? null : markAll.isPending
          ? <View style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><ActivityIndicator size="small" color={colors.text.secondary} /></View>
          : <BarButton icon="check-square" label={t("Отметить всё прочитанным", "Hammasini o'qilgan deb belgilash")} onPress={() => markAll.mutate()} />}
      />
      <Animated.FlatList
        ref={listRef} data={rows} keyExtractor={r => r.key} onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: insets.bottom + SCREEN_END }}
        renderItem={({ item }) => item.type === "day"
          ? <DayHead at={item.at} count={null} sum={null} />
          : <GroupedCell first={item.first} last={item.last}>{card(item.notice)}</GroupedCell>}
        onEndReachedThreshold={0.6} onEndReached={() => { if (hasNextPage && !isFetchingNextPage) void fetchNextPage(); }}
        ListHeaderComponent={
          <View style={{ gap: Spacing.sm, paddingBottom: Spacing.xs }}>
            <Segmented testID="notices-view" value={view} onChange={setView} items={[
              { key: "all", label: t("Все", "Hammasi") },
              { key: "unread", label: unread > 0 ? t(`Непрочитанные · ${unread}`, `O'qilmagan · ${unread}`) : t("Непрочитанные", "O'qilmagan") },
            ]} />
            {isError && data ? <StaleNote at={dataUpdatedAt} /> : null}
          </View>
        }
        ListFooterComponent={isFetchingNextPage ? <ActivityIndicator color={colors.accent.primary} style={{ marginVertical: Spacing.lg }} /> : null}
        ListEmptyComponent={
          data ? <EmptyNote
              icon="bell" title={unreadOnly ? t("Непрочитанных нет", "O'qilmaganlar yo'q") : t("Уведомлений нет", "Bildirishnomalar yo'q")}
              text={unreadOnly ? t("Всё, что приходило, вы уже открыли.", "Kelganlarning hammasini ochgansiz.") : t("Здесь останется всё, что приходило на телефон.", "Telefonga kelganlarning hammasi shu yerda qoladi.")} />
            : isError ? <EmptyNote
                icon="wifi-off" tone="amber" title={t("Не удалось загрузить уведомления", "Bildirishnomalar yuklanmadi")} text={errorText(error)}
                action={t("Повторить", "Qayta urinish")} onAction={() => void refetch()} />
              : <RowsSkeleton count={7} />
        }
      />
    </View>
  );
}
