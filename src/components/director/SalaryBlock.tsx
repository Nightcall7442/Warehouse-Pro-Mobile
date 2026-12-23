/** Зарплата человека за месяц: начислено, из чего сложилось, сколько уже на руках. */
import React from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { getSalaryOf, getTeamPayouts, type MySalary } from "../../api";
import { useT } from "../../i18n";
import { minus } from "../../lib/minus";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { ShimmerSkeleton } from "../Animated";
import { Failed } from "../home/Overview";
import { Group, SectionHead } from "../kit/Group";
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
  const perDay = s.mealAllowance + s.travelAllowance;
  return (
    <Group testID="salary-of">
      <View style={{ paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}>
        <SumLine label={t("Оклад", "Maosh")} value={formatMoney(s.baseSalary)} />
        {courier ? (
          <SumLine label={t("За доставки", "Yetkazish uchun")} value={formatMoney(s.deliveryPay)}
            note={s.courierPayMode === "percent" ? `${formatMoney(s.deliveredAmount)} × ${s.commissionRate}%` : `${s.deliveredCount} × ${formatMoney(s.deliveryRate)}`} />
        ) : s.commissionAmount > 0 || s.commissionRate > 0 ? (
          <SumLine label={t("Комиссия", "Komissiya")} value={formatMoney(s.commissionAmount)}
            // Свой процент у товаров — «продажи × процент» уже не сходится с суммой, и умножение читалось бы ошибкой.
            note={s.productRateCount > 0 ? t(`у ${s.productRateCount} товаров свой процент`, `${s.productRateCount} ta tovarda o'z foizi`) : `${formatMoney(s.salesAmount)} × ${s.commissionRate}%`} />
        ) : null}
        {s.allowancePay > 0 ? <SumLine label={t("Обед и дорожные", "Tushlik va yo'l")} value={formatMoney(s.allowancePay)} note={t(`${s.workDays} раб. дн. × ${formatMoney(perDay)}`, `${s.workDays} ish kuni × ${formatMoney(perDay)}`)} /> : null}
        {s.breakdown.fraudDeduction < 0 ? <SumLine label={t("Вычет за подозрительные визиты", "Shubhali tashriflar uchun ushlanma")} value={minus(s.breakdown.fraudDeduction)} color={colors.status.dangerInk} /> : null}
        {(s.breakdown.cashShortage ?? 0) < 0 ? <SumLine label={t("Недостача", "Kamomad")} value={minus(s.breakdown.cashShortage ?? 0)} color={colors.status.dangerInk} /> : null}
        <SumLine total label={t("Начислено", "Hisoblangan")} value={formatMoney(s.totalSalary)} />
        {given !== undefined ? <>
          <SumLine label={t("Выдано", "Berilgan")} value={formatMoney(given)} />
          <SumLine label={given > s.totalSalary ? t("Выдано больше на", "Ortiqcha berilgan") : t("Осталось выдать", "Berish qoldi")} value={formatMoney(Math.abs(s.totalSalary - given))} strong />
        </> : null}
      </View>
      {given === undefined ? <Text style={{ paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.tertiary }}>{t("Выдачи не загрузились", "To'lovlar yuklanmadi")}</Text> : null}
    </Group>
  );
}
