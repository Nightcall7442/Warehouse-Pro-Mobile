/**
 * План: маршрут на сегодня и как идёт месяц.
 *
 * Порядок блоков прежний — норма, визиты, долги, показатели. Изменилось
 * главное: следующий визит развёрнут, с заказом, картой, звонком и отметкой
 * под рукой; ход дня стоит под заголовком и не уезжает.
 */
import React, { useCallback, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import type { Plan } from "../../src/api";
import { useLocation } from "../../src/hooks/useLocation";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useScreenFocused } from "../../src/hooks/useScreenFocused";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useScrollTopOnFocus } from "../../src/hooks/useScrollTopOnFocus";
import { useShopFacts } from "../../src/hooks/useShopFacts";
import { unlessMoved, useSteady } from "../../src/hooks/useSteady";
import { useTodayPlans } from "../../src/hooks/useTodayPlans";
import { useVisitMark } from "../../src/hooks/useVisitMark";
import { useT } from "../../src/i18n";
import { mapUrl } from "../../src/lib/courier-route";
import { dayPlan, nearestOrder, planRows, type DayPart, type PlanItem } from "../../src/lib/day-plan";
import { callPhone, openMap } from "../../src/lib/outside";
import { ROUTE_LIMIT } from "../../src/lib/shop-list";
import { dots } from "../../src/lib/text";
import { kmBetween, routeLink } from "../../src/lib/way";
import { useAuthStore } from "../../src/store/auth";
import { useThemeColors } from "../../src/store/theme";
import { notify } from "../../src/store/toast";
import { Spacing } from "../../src/theme";
import { MonthlyPlanCard } from "../../src/components/MonthlyPlanCard";
import { StaleNote } from "../../src/components/StaleNote";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { Group, RowsSkeleton, SectionHead } from "../../src/components/kit/Group";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { BarButton, TopBar } from "../../src/components/kit/TopBar";
import { DayStrip } from "../../src/components/plans/DayStrip";
import { GpsOffHint } from "../../src/components/plans/GpsOffHint";
import { RouteDebts } from "../../src/components/plans/RouteDebts";
import { ScoreCard } from "../../src/components/plans/ScoreCard";
import { VisitCell, type VisitHandlers } from "../../src/components/plans/VisitCell";
import { useNoOrderGate } from "../../src/components/plans/useNoOrderGate";

const KEYS = [["plans"], ["myQuota"], ["agentKpi"], ["mySalary"]];

export default function PlanScreen() {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const isMerchandiser = useAuthStore(s => s.user?.role) === "merchandiser";
  const listRef = useRef<Animated.FlatList<PlanItem>>(null);
  const { y, onScroll } = useScrollBar();
  useScrollTopOnFocus(listRef);
  useRefreshOnFocus(KEYS);
  const { control } = usePullQueries(KEYS);

  const { plans, queued, loading, failed: plansError, staleAt } = useTodayPlans({ live: useScreenFocused() });
  const factsOf = useShopFacts(plans);
  const { mark, markWithPhoto, busy } = useVisitMark();
  const { ask, sheet } = useNoOrderGate();
  // Место здесь только подсказывает расстояние: само разрешение экран не спрашивает.
  const { location, refresh: findMe } = useLocation({ ask: false });
  const [picked, setPicked] = useState<number | null>(null);
  // «Сначала ближайшие»: порядок считается один раз, по нажатию, — иначе точки
  // менялись бы местами под пальцем, пока агент едет.
  const [order, setOrder] = useState<readonly number[] | null>(null);

  const day = useMemo(() => dayPlan(plans ?? [], order), [plans, order]);
  const rows = useMemo(() => planRows(day, picked), [day, picked]);
  const points = useMemo(() => day.ahead.flatMap(s => factsOf(s.plan).at ?? []).slice(0, ROUTE_LIMIT), [day, factsOf]);

  const toggleNearest = async () => {
    if (order) { setOrder(null); return; }
    const me = location ?? await findMe();
    if (!me) { notify.error(t("Не нашли, где вы. Включите геолокацию и попробуйте ещё раз.", "Qayerdaligingiz topilmadi. Geolokatsiyani yoqib, qayta urinib ko'ring.")); return; }
    const near = nearestOrder(day.ahead, me, p => factsOf(p).at);
    if (near.length === 0) { notify.info(t("У магазинов маршрута нет точек на карте", "Marshrutdagi do'konlarning xaritadagi nuqtasi yo'q")); return; }
    setOrder(near);
    setPicked(null);
  };

  // Отметили визит — на его место встал следующий: второе касание того же «Готово» его не закрывает.
  const still = useSteady(rows.map(r => r.key).join(), `${picked} ${order?.join()}`);
  const on = useMemo<VisitHandlers>(() => {
    const meant = unlessMoved(still);
    const shop = (plan: Plan) => { if (plan.shopId) router.push({ pathname: "/shop/[id]", params: { id: String(plan.shopId) } }); };
    const common = { expand: setPicked, shop, way: openMap, call: callPhone, postpone: meant((p: Plan) => { void mark(p, "skipped"); }), restore: meant((p: Plan) => { setPicked(p.id); void mark(p, "planned"); }) };
    if (isMerchandiser) {
      /*
        «Готово» у мерчандайзера — это отчёт: фото полки, чек-лист, заметки.
        Кнопка ставила «посещён» без ничего: роль не производила ни одного
        отчёта, а KPI считал визиты сделанными.
      */
      return { ...common, done: meant((p: Plan) => router.push({ pathname: "/merchandiser/visit", params: { planId: String(p.id), shopId: String(p.shopId ?? ""), shopName: p.shopName ?? t("Магазин", "Do'kon") } })) };
    }
    return {
      ...common,
      order: meant((p: Plan) => router.push({ pathname: "/order/new", params: { shopId: String(p.shopId ?? ""), shopName: p.shopName ?? "" } })),
      // Без заказа — сначала причина: отметка (и снимок) уходит вместе с ней.
      done: meant((p: Plan) => ask(p, choice => { void mark(p, "visited", choice); })),
      photo: meant((p: Plan) => ask(p, choice => { void markWithPhoto(p, choice); })),
    };
  }, [ask, isMerchandiser, mark, markWithPhoto, router, still, t]);

  const renderItem = useCallback(({ item }: { item: PlanItem }) => {
    if (item.type === "head") return <PartHead part={item.part} count={item.count} onRoute={item.part === "ahead" && points.length > 1 ? () => openMap(routeLink(points)) : undefined} />;
    const { plan } = item.stop;
    const facts = factsOf(plan);
    return (
      <VisitCell
        item={item} on={on} busy={busy.has(plan.id)} action={queued.get(plan.id)}
        km={location && facts.at ? kmBetween(location, facts.at) : null} phone={facts.phone} photo={facts.photo}
        way={facts.at ? routeLink([facts.at]) : mapUrl(plan)}
      />
    );
  }, [busy, factsOf, location, on, points, queued]);

  const allDone = day.total > 0 && day.ahead.length === 0 && day.postponed.length === 0;
  const withOrder = day.passed.filter(s => s.plan.hasOrder).length;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar
        title={t("План", "Reja")} y={y} onBack={isMerchandiser ? undefined : () => router.back()}
        right={day.ahead.length > 1 ? <BarButton icon="navigation" active={order !== null} label={t("Сначала ближайшие", "Avval yaqinlari")} onPress={() => { void toggleNearest(); }} testID="plan-nearest" /> : null}
      >
        <DayStrip day={day} loading={loading} />
      </TopBar>
      <Animated.FlatList
        ref={listRef} data={rows} keyExtractor={row => row.key} renderItem={renderItem}
        onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        initialNumToRender={8} maxToRenderPerBatch={10} windowSize={9}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: SCREEN_END }}
        ListHeaderComponent={
          <View style={{ gap: Spacing.md }}>
            <MonthlyPlanCard quiet={isMerchandiser} />
            <GpsOffHint />
            {staleAt !== null ? <StaleNote at={staleAt} /> : null}
            {allDone ? (
              <Group style={{ marginBottom: Spacing.sm }}>
                <EmptyNote compact icon="check-circle" tone="green" title={t("Все визиты пройдены", "Barcha tashriflar bajarildi")}
                  text={isMerchandiser ? undefined : dots(t(`с заказом ${withOrder}`, `buyurtma bilan ${withOrder}`), day.total > withOrder && t(`без заказа ${day.total - withOrder}`, `buyurtmasiz ${day.total - withOrder}`))} />
              </Group>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          loading ? <View style={{ paddingTop: Spacing.lg }}><RowsSkeleton count={4} lead={36} /></View>
          // «Не загрузилось» и «визитов нет» — разные вещи: без этой ветки агент
          // вне зоны покрытия видел пустой день и считал, что ничего не назначено.
          : plansError ? <EmptyNote icon="wifi-off" tone="amber" title={t("Не удалось загрузить план", "Rejani yuklab bo'lmadi")} text={t("Это сбой связи, а не пустой день. Потяните вниз, чтобы повторить.", "Bu aloqa xatosi, bo'sh kun emas. Qayta urinish uchun pastga torting.")} />
          : <EmptyNote icon="calendar" title={t("На сегодня визитов нет", "Bugun tashrif yo'q")} text={t("Планы визитов появятся здесь", "Tashrif rejalari shu yerda chiqadi")} />
        }
        ListFooterComponent={
          <View style={{ gap: Spacing.xl, paddingTop: Spacing.xl }}>
            {plans && plans.length > 0 && !isMerchandiser ? <RouteDebts plans={plans} onShop={on.shop} /> : null}
            <ScoreCard />
          </View>
        }
      />
      {sheet}
    </View>
  );
}

function PartHead({ part, count, onRoute }: { part: DayPart; count: number; onRoute?: () => void }) {
  const t = useT();
  const title = { ahead: t("Впереди", "Oldinda"), postponed: t("Отложены", "Keyinga qoldirilgan"), passed: t("Пройдено", "Bajarilgan") }[part];
  return <SectionHead title={title} count={String(count)} action={onRoute ? t("Весь маршрут", "Butun marshrut") : undefined} onAction={onRoute} style={{ marginTop: Spacing.lg }} />;
}
