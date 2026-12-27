/** Деньги — вкладка директора: заработали ли, куда ушло, где сейчас и сколько выдать. */
import React, { useRef, useState } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import { Redirect } from "expo-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getPnl } from "../../src/api";
import { FadeInItem, ShimmerSkeleton } from "../../src/components/Animated";
import { MonthSwitch } from "../../src/components/director/MonthSwitch";
import { SalariesDoor, WhereMoney } from "../../src/components/director/MoneyDoors";
import { ProfitDays } from "../../src/components/director/ProfitDays";
import { ProfitParts } from "../../src/components/director/ProfitParts";
import { ProfitPlate } from "../../src/components/director/ProfitPlate";
import { Failed } from "../../src/components/home/Overview";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { TopBar } from "../../src/components/kit/TopBar";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useScrollTopOnFocus } from "../../src/hooks/useScrollTopOnFocus";
import { useToday } from "../../src/hooks/useToday";
import { useLang, useT } from "../../src/i18n";
import { monthSpan, monthTitle } from "../../src/lib/months";
import { isTabVisible } from "../../src/lib/tabs";
import { dayDate } from "../../src/lib/team-plans";
import { useAuthStore } from "../../src/store/auth";
import { useThemeColors } from "../../src/store/theme";
import { Radii, Spacing } from "../../src/theme";

const KEYS = [["pnl"], ["receivablesAging"], ["controlStatus"], ["fieldMoney"], ["stockValue"], ["expirySummary"], ["salaryReport"], ["teamPayouts"]];

export default function MoneyScreen() {
  const role = useAuthStore(s => s.user?.role);
  // Роль ещё не прочитана — ждём; чужая — прибыль фирмы не её дело.
  if (!role) return null;
  return isTabVisible("money", role) ? <Money /> : <Redirect href="/" />;
}

function Money() {
  const t = useT();
  const colors = useThemeColors();
  const scrollRef = useRef<Animated.ScrollView>(null);
  const { y, onScroll } = useScrollBar();
  const [back, setBack] = useState(0);
  const { control } = usePullQueries(KEYS);
  useScrollTopOnFocus(scrollRef);
  useRefreshOnFocus(KEYS);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Деньги", "Moliya")} y={y}>
        <View style={{ paddingHorizontal: Spacing.sm, paddingBottom: 4 }}><MonthSwitch back={back} onChange={setBack} /></View>
      </TopBar>
      <Animated.ScrollView ref={scrollRef} onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: SCREEN_END, gap: Spacing.lg }}>
        <Profit back={back} />
        <SalariesDoor back={back} />
        {/* Долги, деньги на руках и склад — всегда на сейчас, месяц их не меняет. */}
        <WhereMoney />
      </Animated.ScrollView>
    </View>
  );
}

function Profit({ back }: { back: number }) {
  const t = useT();
  const lang = useLang();
  const today = dayDate(useToday());
  const span = monthSpan(back, today);
  const { data, isError, isPlaceholderData } = useQuery({
    queryKey: ["pnl", span.from, span.to], queryFn: () => getPnl(span.from, span.to), retry: false, staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
  if (!data) return isError ? <Failed title={t("Не удалось посчитать прибыль", "Foydani hisoblab bo'lmadi")} /> : <><ShimmerSkeleton height={190} radius={Radii.xxl} /><ShimmerSkeleton height={260} radius={Radii.xl} /></>;
  return (
    // Пока едет другой месяц, прежние числа приглушены: их легко принять за новые.
    <View collapsable={false} style={{ gap: Spacing.lg, opacity: isPlaceholderData ? 0.45 : 1 }}>
      <FadeInItem><ProfitPlate pnl={data} /></FadeInItem>
      <ProfitParts now={data.current} />
      <ProfitDays pnl={data} title={t(`за ${monthTitle(back, lang, today)}`, `${monthTitle(back, lang, today)} oyida`)} />
    </View>
  );
}
