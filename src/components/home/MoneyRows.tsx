/*
  Деньги человека — строками одной карточки: что на руках, что в машине, что
  должны. Кому какая строка положена, решает роль; пустая строка («0 сум»)
  не показывается: она занимает место и ничего не сообщает.

  Отказ сервера гасится молча: главная не про деньги, и ронять её из-за них
  нельзя.
*/
import React from "react";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useT } from "../../i18n";
import { getMyCash, getMyVans, getReceivablesAging, getVanStatus } from "../../api";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { useMyDebts } from "../../hooks/useMyDebts";
import { debtorTotals } from "../../lib/debtors";
import { debtTotals } from "../../lib/my-debts";
import { plural } from "../../lib/plural";
import { dots } from "../../lib/text";
import { FadeInItem } from "../Animated";
import { Group, IconTile, Row, type RowProps } from "../kit/Group";

/**
 * «Наличные на руках» — сколько сдать офису и по скольким заказам. Считается
 * по расчёту заказов (order.myCash): наличные, записанные в поле и ещё не
 * принятые офисом.
 */
function useCashRow(enabled: boolean): RowProps | null {
  const t = useT();
  const { data: m } = useQuery({ queryKey: ["myCash"], queryFn: getMyCash, retry: false, staleTime: 60_000, enabled });
  if (!m || m.amount <= 0) return null;
  return {
    testID: "home-cash-card",
    lead: <IconTile icon="dollar-sign" tone="amber" />,
    kicker: t("Наличные на руках", "Qo'ldagi naqd pul"),
    title: formatMoney(m.amount),
    // Остались одни излишки прошлых расчётов — заказов за ними нет.
    subtitle: dots(t("сдать в офис", "ofisga topshirish"), m.orders > 0 && t(`${m.orders} ${plural(m.orders, "заказ", "заказа", "заказов")}`, `${m.orders} ta buyurtma`)),
  };
}

/** «Моя машина» — только водителю и только когда ван-селлинг включён в настройках фирмы. */
function useVanRow(allowed: boolean): RowProps | null {
  const router = useRouter();
  const t = useT();
  const status = useQuery({ queryKey: ["van", "status"], queryFn: getVanStatus, retry: false, staleTime: 300_000, enabled: allowed });
  const enabled = allowed && status.data?.enabled === true;
  const vans = useQuery({ queryKey: ["van", "list"], queryFn: getMyVans, retry: false, enabled });
  const van = vans.data?.[0];
  if (!enabled || !van) return null;
  const full = van.units > 0;
  return {
    testID: "home-van-card",
    lead: <IconTile icon="truck" tone="teal" />,
    kicker: dots(t("Моя машина", "Mening mashinam"), van.name),
    title: full ? formatMoney(van.value) : t("Пусто, ждёт загрузки", "Bo'sh, yuklashni kutmoqda"),
    subtitle: full ? t(`${van.items} ${plural(van.items, "товар", "товара", "товаров")}`, `${van.items} xil tovar`) : undefined,
    chevron: true,
    onPress: () => router.push("/van"),
  };
}

/**
 * Долги своих магазинов. Вопрос «кому идти собирать» задают каждое утро,
 * вместе с маршрутом, — а дверь к ним была одна, в профиле. Только агенту:
 * у курьера своих заказов нет, начальник смотрит долги всей фирмы.
 */
function useMyDebtsRow(enabled: boolean): RowProps | null {
  const router = useRouter();
  const t = useT();
  const { shops: list } = useMyDebts(enabled);
  // Магазин, где деньги уже взяты, в счёт не идёт: ехать туда не за чем.
  const { shops, remaining } = debtTotals(list ?? []);
  if (!enabled || shops === 0) return null;
  return {
    testID: "home-debts",
    lead: <IconTile icon="alert-circle" tone="red" />,
    kicker: t(`Долги · ${shops} ${plural(shops, "магазин", "магазина", "магазинов")}`, `Qarzlar · ${shops} ta do'kon`),
    title: formatMoney(remaining),
    chevron: true,
    onPress: () => router.push("/debts"),
  };
}

/** Долги магазинов всей фирмы. Ключ тот же, что у экрана «Долги»: он откроется уже посчитанным. */
function useDebtorsRow(enabled: boolean): RowProps | null {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const { data: aging } = useQuery({ queryKey: ["receivablesAging"], queryFn: getReceivablesAging, retry: false, enabled });
  const debts = debtorTotals(aging);
  if (debts.totalDebt <= 0) return null;
  return {
    testID: "home-debtors",
    lead: <IconTile icon="alert-circle" tone="red" />,
    kicker: t(`Долги · ${debts.debtorCount} ${plural(debts.debtorCount, "магазин", "магазина", "магазинов")}`, `Qarzlar · ${debts.debtorCount} ta do'kon`),
    title: formatMoney(debts.totalDebt),
    // Просроченное — единственное число здесь, по которому что-то делают.
    note: debts.overdue > 0 ? { text: t("старше месяца:", "bir oydan eski:") + " " + formatMoney(debts.overdue), color: colors.status.dangerInk } : undefined,
    chevron: true,
    onPress: () => router.push("/debtors"),
  };
}

export function MoneyRows({ role }: { role: string | undefined }) {
  const field = role === "agent" || role === "courier";
  const rows = [
    useCashRow(field),
    // Супервайзер тоже может быть водителем машины; офису строка не нужна.
    useVanRow(field || role === "supervisor"),
    useMyDebtsRow(role === "agent"),
    useDebtorsRow(role === "supervisor" || role === "ceo" || role === "operator"),
  ].filter(r => r !== null);
  if (rows.length === 0) return null;
  return <FadeInItem><Group>{rows.map(r => <Row key={r.testID} {...r} />)}</Group></FadeInItem>;
}
