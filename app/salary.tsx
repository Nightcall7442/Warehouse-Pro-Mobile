/**
 * «Моя зарплата» — начислено, из чего сложилось и сколько уже на руках.
 *
 * Разложение — не украшение: человек, получающий деньги, должен пересчитать их
 * в уме, иначе спор «мне недоплатили» решать нечем. Месяцы листаются назад:
 * первого числа «начислено» обнуляется, а платят как раз за прошлый.
 */
import React, { useState } from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getMyPayouts, getMySalary } from "../src/api";
import { MonthSwitch } from "../src/components/director/MonthSwitch";
import { usePlateText } from "../src/components/home/plate-text";
import { Plate } from "../src/components/home/Plate";
import { EmptyNote } from "../src/components/kit/EmptyNote";
import { Group, SectionHead } from "../src/components/kit/Group";
import { Money } from "../src/components/kit/Money";
import { SCREEN_END } from "../src/components/kit/sizes";
import { TopBar } from "../src/components/kit/TopBar";
import { PayoutsGroup } from "../src/components/salary/PayoutsGroup";
import { SalaryLines } from "../src/components/salary/SalaryLines";
import { StaleNote } from "../src/components/StaleNote";
import { ShimmerSkeleton } from "../src/components/Animated";
import { usePullQueries } from "../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../src/hooks/useRefreshOnFocus";
import { useScrollBar } from "../src/hooks/useScrollBar";
import { useToday } from "../src/hooks/useToday";
import { useT } from "../src/i18n";
import { errorText } from "../src/lib/error-text";
import { monthsSince } from "../src/lib/months";
import { dayDate } from "../src/lib/team-plans";
import { useAuthStore } from "../src/store/auth";
import { formatMoney } from "../src/store/branding";
import { useThemeColors } from "../src/store/theme";
import { Radii, Spacing, Typography } from "../src/theme";

const KEYS = [["mySalary"], ["myPayouts"]];

export default function SalaryScreen() {
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const courier = useAuthStore(s => s.user?.role) === "courier";
  const { y, onScroll } = useScrollBar();
  const { control } = usePullQueries(KEYS);
  useRefreshOnFocus(KEYS);
  const today = dayDate(useToday());
  const [back, setBack] = useState(0);

  // Этот месяц лежит под тем же ключом, что и у «Показателей»: открытый экран достаётся посчитанным.
  const now = useQuery({ queryKey: ["mySalary", "month"], queryFn: () => getMySalary("month"), retry: false });
  const past = useQuery({ queryKey: ["mySalary", "month", back], queryFn: () => getMySalary("month", back), enabled: back > 0, retry: false });
  const given = useQuery({ queryKey: back ? ["myPayouts", back] : ["myPayouts"], queryFn: () => getMyPayouts("month", back), retry: false });
  const { data: salary, isError, isLoading, error, dataUpdatedAt, refetch } = back ? past : now;
  // Выдачи не загрузились — остаток не называем: «осталось всё» было бы неправдой.
  const paid = given.data?.filter(p => p.inPeriod !== false).reduce((acc, p) => acc + (Number(p.amount) || 0), 0);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Моя зарплата", "Mening oyligim")} y={y} onBack={() => router.back()} />
      <Animated.ScrollView
        onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: insets.bottom + SCREEN_END, gap: Spacing.md }}
      >
        <MonthSwitch back={back} onChange={setBack} far={monthsSince(now.data?.firstMonth, today)} />
        {salary && (isError || given.isError) ? <StaleNote at={isError ? dataUpdatedAt : given.dataUpdatedAt || dataUpdatedAt} /> : null}
        {isLoading || given.isLoading ? (
          <>
            <ShimmerSkeleton height={168} radius={Radii.xl} />
            <ShimmerSkeleton height={220} radius={Radii.xl} />
          </>
        ) : !salary ? (
          <Group><EmptyNote compact icon="wifi-off" tone="amber" title={t("Не удалось загрузить зарплату", "Oylikni yuklab bo'lmadi")} text={errorText(error)} action={t("Повторить", "Qayta urinish")} onAction={() => { void refetch(); }} /></Group>
        ) : (
          <>
            <Earned total={salary.totalSalary} paid={paid} current={back === 0} />
            <View>
              <SectionHead title={t("Из чего сложилось", "Nimadan tashkil topgan")} />
              <Group testID="salary-lines"><View style={{ paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}><SalaryLines salary={salary} courier={courier} /></View></Group>
            </View>
          </>
        )}
        {given.isLoading ? null : <PayoutsGroup payouts={given.data} past={back > 0} onRetry={() => { void given.refetch(); }} />}
      </Animated.ScrollView>
    </View>
  );
}

/** Вопрос у человека один — «сколько мне ещё отдадут»: начислено, выдано и остаток стоят рядом. */
function Earned({ total, paid, current }: { total: number; paid: number | undefined; current: boolean }) {
  const t = useT();
  const colors = useThemeColors();
  const { small, big } = usePlateText();
  const rest = paid === undefined ? 0 : total - paid;
  return (
    <Plate>
      <Text style={small}>{current ? t("Начислено на сегодня", "Bugungi kunga hisoblangan") : t("Начислено", "Hisoblangan")}</Text>
      <Money value={total} size={33} color={colors.hero.ink} unitColor={colors.hero.inkSoft} />
      {paid === undefined ? null : (
        <View testID="salary-rest" style={{ marginTop: 11, gap: 4 }}>
          <View style={{ height: 1, marginBottom: 7, backgroundColor: colors.hero.inkSoft, opacity: 0.22 }} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", columnGap: Spacing.md }}>
            <Text style={small}>{t("Выдано", "Berilgan")}</Text>
            <Text style={[small, { fontVariant: ["tabular-nums"] }]}>{formatMoney(paid)}</Text>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", columnGap: Spacing.md }}>
            {/* Дали больше начисленного — так и сказано, а не «остаток 0». */}
            <Text style={small}>{rest < 0 ? t("Выдано больше на", "Ortiqcha berilgan") : t("Осталось получить", "Olish qoldi")}</Text>
            <Text style={[big, { fontSize: Typography.size.xl, lineHeight: 26 }]}>{formatMoney(Math.abs(rest))}</Text>
          </View>
        </View>
      )}
    </Plate>
  );
}
