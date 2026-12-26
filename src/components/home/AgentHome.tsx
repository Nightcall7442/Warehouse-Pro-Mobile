// Warehouse Pro — «Мой день»: главная агента и мерчандайзера.
import React, { useMemo } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getMyOrders, getRevenueTrend, type Order } from "../../api";
import { useToday } from "../../hooks/useToday";
import { useTodayPlans } from "../../hooks/useTodayPlans";
import { useAuthStore } from "../../store/auth";
import { useT } from "../../i18n";
import { dayKey, daysAgo, localDay } from "../../lib/dates";
import { dayDate } from "../../lib/team-plans";
import { FadeInItem } from "../Animated";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, RowsSkeleton, SectionHead } from "../kit/Group";
import { DayPlate } from "./DayPlate";
import { HomeScroll } from "./HomeScroll";
import { MainButton } from "./MainButton";
import { MoneyRows } from "./MoneyRows";
import { MONEY_KEYS } from "./money-keys";
import { OrderRows } from "./OrderRows";
import { QuickTiles, type QuickTile } from "./QuickTiles";
import { SalesCard } from "./SalesCard";
import { TrackingOff } from "./TrackingOff";
import { VisitsToday } from "./VisitsToday";

/** Отменённые и возвращённые — не выручка: товар вернулся, денег за него нет. */
const NOT_REVENUE = new Set(["cancelled", "returned"]);

const KEYS = [["plans"], ["myOrders"], ["revenueTrend"], ["notificationCounts"], ["announcements"], ...MONEY_KEYS];

export function AgentHome() {
  const router = useRouter();
  const t = useT();
  const role = useAuthStore(s => s.user?.role);
  /*
    Мерчандайзер заказов не оформляет: его работа — визиты и отчёты по ним.
    Раньше главная показывала ему «Динамику продаж», «Новый заказ» и «Мои
    заказы сегодня» — три пустых блока о чужой работе поверх единственного
    нужного. Ему остаются визиты, магазины, GPS и профиль.
  */
  const sells = role !== "merchandiser";

  // Сервер шлёт голые суммы, без чисел, — день, которым они кончаются, едет вместе с ними:
  // иначе наутро без связи вчерашняя выручка встала бы под сегодняшнее число.
  const { data: week } = useQuery({ queryKey: ["revenueTrend"], queryFn: async () => ({ last: dayKey(new Date()), sums: await getRevenueTrend(7) }), retry: false, enabled: sells });
  const today = useTodayPlans();
  const { data: myOrders, isLoading: ordersLoading, isError } = useQuery({ queryKey: ["myOrders"], queryFn: getMyOrders, retry: false, enabled: sells });
  // Обновление сорвалось, но заказы уже на экране — показываем их, а не ошибку.
  const ordersFailed = isError && !myOrders;

  const date = useToday();
  const todayOrders = useMemo(() => (myOrders ?? []).filter(o => localDay(o.createdAt) === date), [myOrders, date]);
  /**
   * Выручка за сегодня — по ВСЕМ сегодняшним заказам, а не по пяти показанным
   * ниже: сложить витрину значило бы занизить сумму ровно с шестого заказа.
   *
   * Частичный возврат оформляется документом, а заказ остаётся delivered, и
   * сколько из него вернули, в списке не приходит: такой заказ считается
   * целиком. Занижать было бы хуже — агент недосчитался бы заработанного.
   */
  const totals = useMemo(() => {
    const counted = todayOrders.filter(o => !NOT_REVENUE.has(o.status));
    return { count: counted.length, sum: counted.reduce((acc, o) => acc + (Number(o.total) || 0), 0) };
  }, [todayOrders]);
  const days = useMemo(() => (week ? week.sums.map((sum, i, all) => ({ at: daysAgo(all.length - 1 - i, dayDate(week.last)), sum: Number(sum) || 0 })) : []), [week]);

  const gps: QuickTile = { key: "gps", icon: "navigation", tone: "green", label: "GPS", onPress: () => router.push("/(tabs)/gps") };
  const route: QuickTile = { key: "route", icon: "map-pin", tone: "brand", label: t("Маршрут", "Marshrut"), onPress: () => router.push("/(tabs)/plan") };
  const tiles: QuickTile[] = sells ? [
    route,
    { key: "scan", icon: "maximize", tone: "blue", label: t("Штрих-код", "Shtrix-kod"), onPress: () => router.push("/(tabs)/barcode") },
    gps,
    { key: "salary", icon: "credit-card", tone: "pink", label: t("Зарплата", "Oylik"), onPress: () => router.push("/salary") },
  ] : [
    route,
    { key: "shops", icon: "shopping-bag", tone: "blue", label: t("Магазины", "Do'konlar"), onPress: () => router.push("/(tabs)/shops") },
    gps,
    { key: "profile", icon: "user", tone: "pink", label: t("Профиль", "Profil"), onPress: () => router.push("/(tabs)/profile") },
  ];

  return (
    <HomeScroll title={t("Мой день", "Mening kunim")} keys={KEYS}>
      {sells ? (
        <DayPlate
          sum={totals.sum} orders={totals.count} failed={ordersFailed} loading={ordersLoading}
          visits={today.plans ? { done: today.plans.filter(p => p.status === "visited").length, all: today.plans.length } : null}
          onOrders={() => router.push("/(tabs)/orders")} onVisits={() => router.push("/(tabs)/plan")}
        />
      ) : null}
      {sells ? <MainButton icon="plus" label={t("Новый заказ", "Yangi buyurtma")} onPress={() => router.push("/order/new")} /> : null}
      <QuickTiles items={tiles} />
      <TrackingOff />
      <VisitsToday today={today} />
      <MoneyRows role={role} />
      {sells && days.length > 0 ? <FadeInItem><SalesCard days={days} period={t(`за ${days.length} дней`, `${days.length} kunda`)} /></FadeInItem> : null}
      {sells ? <OrdersToday orders={todayOrders} loading={ordersLoading} failed={ordersFailed} everHad={(myOrders?.length ?? 0) > 0} /> : null}
    </HomeScroll>
  );
}

function OrdersToday({ orders, loading, failed, everHad }: { orders: readonly Order[]; loading: boolean; failed: boolean; everHad: boolean }) {
  const router = useRouter();
  const t = useT();
  return (
    <View>
      <SectionHead title={t("Мои заказы сегодня", "Bugungi buyurtmalarim")} action={t("Все", "Hammasi")} onAction={() => router.push("/(tabs)/orders")} />
      {loading ? <RowsSkeleton count={3} lead={0} /> : orders.length === 0 ? (
        <Group>
          <EmptyNote compact icon={failed ? "wifi-off" : "clipboard"} tone={failed ? "amber" : "brand"}
            title={failed
              ? t("Не удалось загрузить заказы — это сбой связи", "Buyurtmalar yuklanmadi — aloqa uzildi")
              : everHad ? t("Сегодня заказов ещё нет", "Bugun hali buyurtma yo'q") : t("Создайте первый заказ", "Birinchi buyurtmani yarating")} />
        </Group>
      ) : <OrderRows orders={orders.slice(0, 5)} />}
    </View>
  );
}
