/** Из чего сложилась зарплата: одни строки и у человека, и у его начальника. */
import React from "react";
import type { MySalary } from "../../api";
import { useT } from "../../i18n";
import { minus } from "../../lib/minus";
import { formatQty } from "../../lib/units";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { SumLine } from "../director/SumLine";

export function SalaryLines({ salary: s, courier }: { salary: MySalary; courier: boolean }) {
  const t = useT();
  const colors = useThemeColors();
  const perDay = s.mealAllowance + s.travelAllowance;
  /** 3,5 — с запятой, как и суммы рядом. */
  const rate = formatQty(s.commissionRate);
  // Недостача больше зарплаты удерживается не вся: остаток назван, иначе следующий месяц удивит.
  const cut = s.breakdown.cashShortage ?? 0, left = s.cashShortageLeft ?? 0;
  return (
    <>
      <SumLine label={t("Оклад", "Maosh")} value={formatMoney(s.baseSalary)} />
      {courier ? (
        // Школьное умножение, а не одна сумма: «12 × 15 000» проверяют в уме, «180 000» — нет.
        <SumLine label={t("За доставки", "Yetkazish uchun")} value={formatMoney(s.deliveryPay)}
          note={s.courierPayMode === "percent" ? `${formatMoney(s.deliveredAmount)} × ${rate}%` : `${s.deliveredCount} × ${formatMoney(s.deliveryRate)}`} />
      ) : s.commissionAmount > 0 || s.commissionRate > 0 ? (
        <SumLine label={t("Комиссия", "Komissiya")} value={formatMoney(s.commissionAmount)}
          // Свой процент у товаров — «продажи × процент» уже не сходится с суммой, и умножение читалось бы ошибкой.
          note={s.productRateCount > 0 ? t(`у ${s.productRateCount} товаров свой процент`, `${s.productRateCount} ta tovarda o'z foizi`) : `${formatMoney(s.salesAmount)} × ${rate}%`} />
      ) : null}
      {s.allowancePay > 0 ? <SumLine label={t("Обед и дорожные", "Tushlik va yo'l")} value={formatMoney(s.allowancePay)} note={t(`${s.workDays} раб. дн. × ${formatMoney(perDay)}`, `${s.workDays} ish kuni × ${formatMoney(perDay)}`)} /> : null}
      {s.breakdown.fraudDeduction < 0 ? <SumLine label={t("Вычет за подозрительные визиты", "Shubhali tashriflar uchun ushlanma")} value={minus(s.breakdown.fraudDeduction)} color={colors.status.dangerInk} /> : null}
      {cut < 0 || left > 0 ? (
        <SumLine label={t("Недостача, удержано", "Kamomad, ushlab qolindi")} value={minus(cut)} color={colors.status.dangerInk}
          note={left > 0 ? t(`ещё ${formatMoney(left)} не удержано`, `yana ${formatMoney(left)} ushlanmadi`) : undefined} />
      ) : null}
      <SumLine total label={t("Начислено", "Hisoblangan")} value={formatMoney(s.totalSalary)} />
    </>
  );
}
