/** Сотрудник глазами директора: позвонить, посмотреть работу за срок и зарплату. */
import React, { useState } from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getAgentLocations, getEmployees, type Employee, type KpiPeriod } from "../../src/api";
import { AgentWork, VisitsOf } from "../../src/components/director/AgentWork";
import { CourierWork } from "../../src/components/director/CourierWork";
import { PersonFace } from "../../src/components/director/PersonFace";
import { SalaryBlock } from "../../src/components/director/SalaryBlock";
import { seenWords } from "../../src/components/director/seen-words";
import { Failed } from "../../src/components/home/Overview";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { RowsSkeleton } from "../../src/components/kit/Group";
import { Segmented } from "../../src/components/kit/Segmented";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { TileRow, type Tile } from "../../src/components/kit/Tiles";
import { BarButton, TopBar } from "../../src/components/kit/TopBar";
import { useNow } from "../../src/hooks/useNow";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useScreenFocused } from "../../src/hooks/useScreenFocused";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useToday } from "../../src/hooks/useToday";
import { useT } from "../../src/i18n";
import { openPlace } from "../../src/lib/open-place";
import { callPhone } from "../../src/lib/outside";
import { roleMetaFor } from "../../src/lib/roles";
import { canSeeAgentMap, isTabVisible } from "../../src/lib/tabs";
import { seenOf } from "../../src/lib/team";
import { dots } from "../../src/lib/text";
import { useAuthStore } from "../../src/store/auth";
import { useOrderView } from "../../src/store/order-view";
import { useThemeColors } from "../../src/store/theme";
import { Spacing, Typography } from "../../src/theme";

const KEYS = [["employees"], ["agentDetail"], ["courierDetail"], ["planForecast"], ["supervisorPlans"], ["agentLocations"], ["salaryOf"], ["teamPayouts"]];

export default function PersonScreen() {
  const role = useAuthStore(s => s.user?.role);
  if (!role) return null;
  // Страница — продолжение «Команды»: зарплату человека видит тот же, кто видит вкладку.
  return isTabVisible("team", role) ? <PersonPage /> : <Redirect href="/" />;
}

function PersonPage() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { y, onScroll } = useScrollBar();
  const { control } = usePullQueries(KEYS);
  const { data, isError } = useQuery({ queryKey: ["employees"], queryFn: getEmployees, retry: false, staleTime: 5 * 60_000 });
  const person = data?.data.find(e => e.id === id);
  const role = person ? roleMetaFor(t)[person.role]?.label ?? person.role : t("Сотрудник", "Xodim");
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={role} y={y} onBack={() => router.back()}
        // У агента звонок стоит первой плиткой; у остальных плиток нет, и одна кнопка в ряду терялась.
        right={person?.phone && person.role !== "agent" ? <BarButton icon="phone" label={t("Позвонить", "Qo'ng'iroq")} onPress={() => callPhone(person.phone!)} testID="person-call" /> : undefined} />
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: insets.bottom + SCREEN_END, gap: Spacing.lg }}>
        {person ? <Person person={person} />
          : data ? <EmptyNote icon="user-x" title={t("Сотрудника нет в списке", "Xodim ro'yxatda yo'q")} text={t("Возможно, его удалили.", "Ehtimol, u o'chirilgan.")} />
          : isError ? <Failed whole title={t("Не удалось загрузить сотрудника", "Xodim yuklanmadi")} />
          : <RowsSkeleton count={5} lead={44} />}
      </Animated.ScrollView>
    </View>
  );
}

function Person({ person: p }: { person: Employee }) {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const mine = useAuthStore(s => s.user?.role);
  const showOrders = useOrderView(s => s.show);
  const [period, setPeriod] = useState<KpiPeriod>("month");
  const agent = p.role === "agent";
  const courier = p.role === "courier";
  const watching = useScreenFocused();
  const now = useNow(30_000, watching);
  const today = useToday();
  // Часы идут — значит, и точки спрашиваем, пока смотрят: иначе тот, кто на связи, через четверть часа «пропал» бы.
  const points = useQuery({ queryKey: ["agentLocations"], queryFn: getAgentLocations, retry: false, enabled: agent && canSeeAgentMap(mine), refetchInterval: watching ? 30_000 : false });
  const seen = points.data ? seenOf(points.data.find(l => l.agentId === p.id), now) : undefined;

  const tiles: Tile[] = [
    ...(p.phone ? [{ key: "call", icon: "phone", tone: "green", label: t("Позвонить", "Qo'ng'iroq"), onPress: () => callPhone(p.phone!) } satisfies Tile] : []),
    { key: "orders", icon: "clipboard", tone: "brand", label: t("Заказы", "Buyurtmalar"), onPress: () => { showOrders("all", { id: p.id, name: p.name }); openPlace("/(tabs)/orders"); } },
    { key: "visits", icon: "calendar", tone: "purple", label: t("Планы", "Rejalar"), onPress: () => router.push({ pathname: "/team/plans", params: { agent: String(p.id) } }) },
    { key: "map", icon: "map-pin", tone: "blue", label: t("Карта", "Xarita"), onPress: () => router.push({ pathname: "/team/map", params: { agent: String(p.id) } }) },
  ];

  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.base }}>
        <PersonFace id={p.id} name={p.name} photo={p.avatar} size={64} online={seen === undefined ? undefined : seen?.online === true} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ fontFamily: Typography.fontExtraBold, fontSize: 22, lineHeight: 28, letterSpacing: -0.3, color: colors.text.primary }}>{p.name}</Text>
          <Text numberOfLines={1} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary }}>{dots(p.phone, p.status === "active" ? null : t("отключён", "o'chirilgan")) || t("телефон не указан", "telefon ko'rsatilmagan")}</Text>
          {seen !== undefined ? <Text numberOfLines={1} style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: seen?.online ? colors.status.successInk : colors.text.tertiary }}>{seenWords(seen, t, today)}</Text> : null}
        </View>
      </View>
      {agent ? <TileRow items={tiles} /> : null}
      {agent || courier ? (
        <View style={{ gap: Spacing.md }}>
          <Segmented testID="person-period" label={t("Период", "Davr")} value={period} onChange={setPeriod} items={[
            { key: "week", label: t("Неделя", "Hafta") }, { key: "month", label: t("Месяц", "Oy") }, { key: "quarter", label: t("Квартал", "Chorak") },
          ]} />
          {agent ? <AgentWork id={p.id} period={period} /> : <CourierWork id={p.id} period={period} />}
        </View>
      ) : null}
      {agent ? <VisitsOf id={p.id} /> : null}
      <SalaryBlock id={p.id} courier={courier} />
    </>
  );
}
