/** Где сейчас деньги фирмы: у магазинов, у сотрудников, на складе, к выдаче. */
import React from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getControlStatus, getExpirySummary, getFieldMoney, getReceivablesAging, getSalaryReport, getStockValue, getTeamPayouts } from "../../api";
import { useT } from "../../i18n";
import { debtorTotals } from "../../lib/debtors";
import { money } from "../../lib/monthly-plan";
import { plural } from "../../lib/plural";
import { salaryTotals } from "../../lib/salaries";
import { formatMoney } from "../../store/branding";
import { useOrderView } from "../../store/order-view";
import { useThemeColors } from "../../store/theme";
import { Failed } from "../home/Overview";
import { Group, IconTile, Row, RowsSkeleton, SectionHead } from "../kit/Group";

export function WhereMoney() {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const show = useOrderView(s => s.show);
  const aging = useQuery({ queryKey: ["receivablesAging"], queryFn: getReceivablesAging, retry: false });
  const { data: control } = useQuery({ queryKey: ["controlStatus"], queryFn: getControlStatus, retry: false, staleTime: 5 * 60_000 });
  // Выключенный контроль денег сервер отвечает отказом — не спрашиваем.
  const { data: field } = useQuery({ queryKey: ["fieldMoney"], queryFn: getFieldMoney, retry: false, enabled: control?.enabled === true });
  const { data: stock } = useQuery({ queryKey: ["stockValue"], queryFn: getStockValue, retry: false, staleTime: 5 * 60_000 });
  const { data: expiry } = useQuery({ queryKey: ["expirySummary"], queryFn: getExpirySummary, retry: false, staleTime: 5 * 60_000 });

  if (aging.isLoading) return <View><SectionHead title={t("Где сейчас деньги", "Pul hozir qayerda")} /><RowsSkeleton count={3} lead={40} /></View>;
  const debts = aging.data ? debtorTotals(aging.data) : null;
  const hands = field?.onHands.reduce((acc, p) => acc + p.amount, 0) ?? 0;
  const burning = expiry ? expiry.expiredSale + expiry.riskSale : 0;
  return (
    <View>
      <SectionHead title={t("Где сейчас деньги", "Pul hozir qayerda")} />
      {!debts ? <Failed title={t("Не удалось загрузить долги", "Qarzlar yuklanmadi")} /> : (
        <Group>
          <Row testID="money-debts" lead={<IconTile icon="alert-circle" tone="red" />} chevron onPress={() => router.push("/debtors")}
            kicker={debts.debtorCount > 0 ? t(`Долги · ${debts.debtorCount} ${plural(debts.debtorCount, "магазин", "магазина", "магазинов")}`, `Qarzlar · ${debts.debtorCount} ta do'kon`) : t("Долги магазинов", "Do'konlar qarzi")}
            title={debts.totalDebt > 0 ? formatMoney(debts.totalDebt) : t("Долгов нет", "Qarz yo'q")}
            note={debts.overdue > 0 ? { text: t("старше месяца:", "bir oydan eski:") + " " + formatMoney(debts.overdue), color: colors.status.dangerInk } : undefined} />
          {field && hands > 0 ? (
            <Row testID="money-hands" lead={<IconTile icon="users" tone="amber" />} kicker={t("На руках у сотрудников", "Xodimlar qo'lida")} title={formatMoney(hands)}
              subtitle={field.onHands.slice(0, field.onHands.length > 2 ? 1 : 2).map(p => p.name).join(", ") + (field.onHands.length > 2 ? t(` и ещё ${field.onHands.length - 1}`, ` va yana ${field.onHands.length - 1}`) : "")} />
          ) : null}
          {field && field.awaiting.count > 0 ? (
            <Row testID="money-awaiting" lead={<IconTile icon="dollar-sign" tone="green" />} chevron onPress={() => { show("money"); router.navigate("/(tabs)/orders"); }}
              kicker={t(`Ждут расчёта · ${field.awaiting.count} ${plural(field.awaiting.count, "заказ", "заказа", "заказов")}`, `Hisob-kitob kutmoqda · ${field.awaiting.count} ta`)} title={formatMoney(field.awaiting.total)} />
          ) : null}
          {stock && Number(stock.totalRetailValue) > 0 ? (
            <Row testID="money-stock" lead={<IconTile icon="package" tone="blue" />} chevron onPress={() => router.push("/goods")} kicker={t("Товар на складе, по цене продажи", "Ombordagi tovar, sotuv narxida")} title={formatMoney(Number(stock.totalRetailValue))}
              subtitle={Number(stock.totalCostValue) > 0 ? t("закупали за", "xarid narxi") + " " + formatMoney(Number(stock.totalCostValue)) : undefined}
              note={burning > 0 ? { text: t("может сгореть:", "kuyishi mumkin:") + " " + formatMoney(burning), color: colors.status.warningInk } : undefined} />
          ) : null}
        </Group>
      )}
    </View>
  );
}

export function SalariesDoor({ back }: { back: number }) {
  const router = useRouter();
  const t = useT();
  const { data: rows, isError } = useQuery({ queryKey: ["salaryReport", back], queryFn: () => getSalaryReport(back), retry: false });
  const { data: payouts } = useQuery({ queryKey: ["teamPayouts", back], queryFn: () => getTeamPayouts(back), retry: false });
  if (!rows) return isError ? <Failed title={t("Не удалось загрузить зарплаты", "Ish haqi yuklanmadi")} /> : <RowsSkeleton count={1} lead={40} />;
  if (rows.length === 0) return null;
  const sum = salaryTotals(rows, payouts);
  return (
    <Group>
      <Row testID="money-salaries" lead={<IconTile icon="credit-card" tone="purple" />} chevron onPress={() => router.push({ pathname: "/money/salaries", params: { back: String(back) } })}
        kicker={t(`Зарплата · ${rows.length} ${plural(rows.length, "сотрудник", "сотрудника", "сотрудников")}`, `Ish haqi · ${rows.length} xodim`)} title={formatMoney(sum.earned)}
        subtitle={sum.given === null ? undefined : sum.left > 0 ? t(`осталось выдать ${money(sum.left)}`, `berish qoldi: ${money(sum.left)}`) : t("всё выдано", "hammasi berilgan")} />
    </Group>
  );
}
