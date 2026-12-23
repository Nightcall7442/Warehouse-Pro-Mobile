/** Зарплаты команды за месяц: кому сколько начислено, выдано и осталось. */
import React, { useMemo, useState } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getSalaryReport, getTeamPayouts } from "../../src/api";
import { Figures } from "../../src/components/director/Figures";
import { MonthSwitch } from "../../src/components/director/MonthSwitch";
import { PersonFace } from "../../src/components/director/PersonFace";
import { Failed } from "../../src/components/home/Overview";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { Group, Row, RowsSkeleton } from "../../src/components/kit/Group";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { TopBar } from "../../src/components/kit/TopBar";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useT } from "../../src/i18n";
import { moneyParts } from "../../src/lib/monthly-plan";
import { roleMetaFor } from "../../src/lib/roles";
import { salaryLines, salaryTotals } from "../../src/lib/salaries";
import { isTabVisible } from "../../src/lib/tabs";
import { useAuthStore } from "../../src/store/auth";
import { formatAmount } from "../../src/store/branding";
import { useThemeColors } from "../../src/store/theme";
import { Spacing } from "../../src/theme";

export default function SalariesScreen() {
  const role = useAuthStore(s => s.user?.role);
  if (!role) return null;
  return isTabVisible("money", role) ? <Salaries /> : <Redirect href="/" />;
}

function Salaries() {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { y, onScroll } = useScrollBar();
  const [back, setBack] = useState(Number(useLocalSearchParams<{ back?: string }>().back) || 0);
  const { control } = usePullQueries([["salaryReport"], ["teamPayouts"]]);
  const { data: rows, isError } = useQuery({ queryKey: ["salaryReport", back], queryFn: () => getSalaryReport(back), retry: false });
  const { data: payouts } = useQuery({ queryKey: ["teamPayouts", back], queryFn: () => getTeamPayouts(back), retry: false });
  const lines = useMemo(() => salaryLines(rows ?? [], payouts), [rows, payouts]);
  const sum = salaryTotals(rows ?? [], payouts);
  const names = roleMetaFor(t);
  const short = (n: number) => { const [value, unit] = moneyParts(n); return { value, of: unit ? " " + unit : undefined }; };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Зарплаты", "Ish haqi")} y={y} onBack={() => router.back()}>
        <View style={{ paddingHorizontal: Spacing.sm, paddingBottom: 4 }}><MonthSwitch back={back} onChange={setBack} /></View>
      </TopBar>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: insets.bottom + SCREEN_END, gap: Spacing.lg }}>
        {!rows ? (isError ? <Failed whole title={t("Не удалось загрузить зарплаты", "Ish haqi yuklanmadi")} /> : <RowsSkeleton count={8} lead={44} />)
          : rows.length === 0 ? <EmptyNote icon="users" title={t("Сотрудников нет", "Xodim yo'q")} /> : <>
            <Figures testID="salary-sum" items={[
              { key: "earned", label: t("Начислено", "Hisoblangan"), ...short(sum.earned) },
              { key: "given", label: t("Выдано", "Berilgan"), ...(sum.given === null ? { value: "—" } : short(sum.given)) },
              { key: "left", label: t("Осталось", "Qoldi"), ...(sum.given === null ? { value: "—" } : short(sum.left)), color: sum.given !== null && sum.left > 0 ? colors.status.warningInk : undefined },
            ]} />
            <Group>
              {lines.map(l => (
                <Row key={l.id} testID={`salary-${l.id}`} lead={<PersonFace id={l.id} name={l.name} />} title={l.name}
                  subtitle={names[l.role]?.label ?? l.role} value={formatAmount(l.earned)}
                  note={!l.given ? undefined
                    : l.left < 0 ? { text: t("выдано лишнего", "ortiqcha berilgan") + " " + formatAmount(-l.left), color: colors.status.dangerInk }
                    : l.left === 0 ? { text: t("выдано полностью", "to'liq berilgan"), color: colors.status.successInk }
                    : { text: t("выдано", "berilgan") + " " + formatAmount(l.given), color: colors.text.tertiary }}
                  onPress={() => router.push({ pathname: "/team/[id]", params: { id: String(l.id) } })} />
              ))}
            </Group>
          </>}
      </Animated.ScrollView>
    </View>
  );
}
