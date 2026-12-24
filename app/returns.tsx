/** Возвраты фирмы: ответить на новые, принять одобренные. */
import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Redirect, useRouter } from "expo-router";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getReturns, type Return } from "../src/api";
import { ReturnCard } from "../src/components/director/ReturnCard";
import { EmptyNote } from "../src/components/kit/EmptyNote";
import { GroupedCell, RowsSkeleton } from "../src/components/kit/Group";
import { FilterChips } from "../src/components/kit/Segmented";
import { SCREEN_END } from "../src/components/kit/sizes";
import { TopBar } from "../src/components/kit/TopBar";
import { usePullQueries } from "../src/hooks/usePullRefresh";
import { useScrollBar } from "../src/hooks/useScrollBar";
import { useScrollTopOnChange } from "../src/hooks/useScrollTopOnChange";
import { useT } from "../src/i18n";
import { isOffice } from "../src/lib/tabs";
import { useAuthStore } from "../src/store/auth";
import { useThemeColors } from "../src/store/theme";
import { Spacing } from "../src/theme";

type Part = "pending" | "approved" | "all";
const PAGE = 30;

export default function ReturnsScreen() {
  const role = useAuthStore(s => s.user?.role);
  if (!role) return null;
  // Решает возвраты офис; остальным сервер откажет.
  return isOffice(role) ? <Returns /> : <Redirect href="/" />;
}

function Returns() {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const listRef = useRef<Animated.FlatList<Return>>(null);
  const { y, onScroll } = useScrollBar();
  const [view, setView] = useState<Part>("pending");
  const { control } = usePullQueries([["returns"]]);
  useScrollTopOnChange(listRef, [view]);

  const { data: waiting } = useQuery({ queryKey: ["returns", "pending"], queryFn: () => getReturns({ status: "pending" }), retry: false });
  const { data: approved } = useQuery({ queryKey: ["returns", "approved"], queryFn: () => getReturns({ status: "approved" }), retry: false });
  const { data, isError, isPlaceholderData, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey: ["returns", "list", view],
    queryFn: ({ pageParam }) => getReturns({ status: view === "all" ? undefined : view, page: pageParam, pageSize: PAGE }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (pages.length * PAGE < last.total ? pages.length + 1 : undefined),
    retry: false, placeholderData: keepPreviousData,
  });
  // Новый возврат сдвигает страницы — один и тот же приезжает дважды.
  const rows = useMemo(() => [...new Map(data?.pages.flatMap(p => p.data).map(r => [r.id, r])).values()], [data]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Возвраты", "Qaytarishlar")} y={y} onBack={() => router.back()}>
        <FilterChips testID="returns-filter" value={view} onChange={setView} items={[
          { key: "pending", label: t("Ждут ответа", "Javob kutmoqda"), count: waiting?.total, color: colors.status.warning },
          { key: "approved", label: t("Принять товар", "Tovarni qabul qilish"), count: approved?.total, color: colors.status.info },
          { key: "all", label: t("Все", "Hammasi") },
        ]} />
      </TopBar>
      <Animated.FlatList
        ref={listRef} data={rows} keyExtractor={r => String(r.id)} onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        renderItem={({ item, index }) => <GroupedCell first={index === 0} last={index === rows.length - 1}><ReturnCard item={item} /></GroupedCell>}
        style={{ opacity: isPlaceholderData ? 0.5 : 1 }}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: insets.bottom + SCREEN_END }}
        onEndReachedThreshold={0.6} onEndReached={() => { if (hasNextPage && !isFetchingNextPage) void fetchNextPage(); }}
        ListFooterComponent={isFetchingNextPage ? <ActivityIndicator color={colors.accent.primary} style={{ marginVertical: Spacing.lg }} /> : null}
        ListEmptyComponent={
          data ? <EmptyNote icon="check-circle" tone="green" title={view === "all" ? t("Возвратов нет", "Qaytarish yo'q") : t("Всё разобрано", "Hammasi hal qilingan")} text={view === "approved" ? t("Принимать на склад нечего.", "Omborga qabul qilinadigan narsa yo'q.") : undefined} />
          : isError ? <EmptyNote icon="wifi-off" tone="amber" title={t("Не удалось загрузить возвраты", "Qaytarishlar yuklanmadi")} text={t("Это сбой связи. Потяните вниз, чтобы обновить.", "Bu aloqa uzilishi. Yangilash uchun pastga torting.")} />
          : <RowsSkeleton count={5} lead={0} />
        }
      />
    </View>
  );
}
