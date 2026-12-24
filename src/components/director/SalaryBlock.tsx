/** Зарплата человека за месяц: начислено, из чего сложилось, сколько уже на руках. */
import React from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { getSalaryOf, getTeamPayouts, type MySalary } from "../../api";
import { useT } from "../../i18n";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { ShimmerSkeleton } from "../Animated";
import { Failed } from "../home/Overview";
import { Group, SectionHead } from "../kit/Group";
import { SalaryLines } from "../salary/SalaryLines";
import { SumLine } from "./SumLine";

export function SalaryBlock({ id, courier }: { id: number; courier: boolean }) {
  const t = useT();
  const { data, isError } = useQuery({ queryKey: ["salaryOf", id], queryFn: () => getSalaryOf(id, "month"), retry: false });
  const { data: payouts } = useQuery({ queryKey: ["teamPayouts", 0], queryFn: () => getTeamPayouts(0), retry: false });
  return (
    <View>
      <SectionHead title={t("Зарплата за месяц", "Oylik ish haqi")} />
      {data ? <Sheet salary={data} courier={courier} given={payouts?.filter(p => p.userId === id).reduce((acc, p) => acc + (Number(p.amount) || 0), 0)} />
        : isError ? <Failed title={t("Не удалось загрузить зарплату", "Ish haqi yuklanmadi")} />
        : <ShimmerSkeleton height={170} radius={20} />}
    </View>
  );
}

function Sheet({ salary: s, courier, given }: { salary: MySalary; courier: boolean; /** Нет — выдачи не загрузились: остаток не называем. */ given: number | undefined }) {
  const t = useT();
  const colors = useThemeColors();
  return (
    <Group testID="salary-of">
      <View style={{ paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}>
        <SalaryLines salary={s} courier={courier} />
        {given !== undefined ? <>
          <SumLine label={t("Выдано", "Berilgan")} value={formatMoney(given)} />
          <SumLine label={given > s.totalSalary ? t("Выдано больше на", "Ortiqcha berilgan") : t("Осталось выдать", "Berish qoldi")} value={formatMoney(Math.abs(s.totalSalary - given))} strong />
        </> : null}
      </View>
      {given === undefined ? <Text style={{ paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.tertiary }}>{t("Выдачи не загрузились", "To'lovlar yuklanmadi")}</Text> : null}
    </Group>
  );
}
