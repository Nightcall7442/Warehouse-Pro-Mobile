/**
 * «Ждёт вашего решения» — первое, ради чего директор открывает телефон.
 *
 * Заказы, которые стоят без него, — сразу с кнопками «да» и «нет». Ниже то,
 * где решение есть, но не на одно нажатие: возвраты, неполученные деньги,
 * товар с выходящим сроком. Строка есть, только когда за ней есть дело.
 */
import React from "react";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getCompanyOrders, getExpirySummary, getOrderCounts, getReturns, type SmartAlert } from "../../api";
import { useT } from "../../i18n";
import { money } from "../../lib/monthly-plan";
import { plural } from "../../lib/plural";
import { dots } from "../../lib/text";
import { useCurrencySymbol } from "../../store/branding";
import { useOrderView } from "../../store/order-view";
import { useThemeColors } from "../../store/theme";
import { FadeInItem } from "../Animated";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, IconTile, Row, RowsSkeleton, SectionHead } from "../kit/Group";
import { HoldCard } from "../orders/HoldCard";
import { Failed } from "./Overview";

/** Столько заказов решают прямо на главной; остальные — на вкладке «Заказы». */
const HERE = 3;

export function Decisions({ alerts }: { alerts: readonly SmartAlert[] }) {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const unit = useCurrencySymbol();
  const show = useOrderView(s => s.show);
  const held = useQuery({ queryKey: ["companyOrders", "held"], queryFn: () => getCompanyOrders({ status: "pending", pageSize: HERE }), retry: false });
  const { data: counts, isError: countsFailed } = useQuery({ queryKey: ["orderCounts"], queryFn: getOrderCounts, retry: false });
  const { data: returns, isError: returnsFailed } = useQuery({ queryKey: ["returns", "pending"], queryFn: () => getReturns({ status: "pending" }), retry: false });
  const { data: expiry } = useQuery({ queryKey: ["expirySummary"], queryFn: getExpirySummary, retry: false, staleTime: 5 * 60_000 });

  if (held.isLoading) return <Block><RowsSkeleton count={2} lead={0} /></Block>;
  if (!held.data) return <Block><Failed title={t("Не удалось загрузить заказы", "Buyurtmalar yuklanmadi")} /></Block>;

  const orders = (view: "hold" | "money") => { show(view); router.navigate("/(tabs)/orders"); };
  const { data: list, total } = held.data;
  const rest = total - list.length;
  const unpaid = Number(counts?.awaitingMoneyCount ?? 0);
  const burning = expiry ? expiry.riskCount + expiry.expiredCount : 0;
  // Сервер складывает товары в одну подсказку: «Чай, Масло и ещё 12». Прежний
  // присылал по строке на товар, с названием после двоеточия.
  const low = alerts.filter(a => a.type === "low_stock").map(a => ((a.count ?? 1) > 1 ? a.message : a.names?.[0] ?? a.title.split(/:\s(.+)/)[1] ?? a.title));

  const rows = [
    ...list.map(o => <HoldCard key={o.id} order={o} />),
    rest > 0 ? (
      <Row key="rest" chevron testID="decide-rest" lead={<IconTile icon="pause-circle" tone="amber" />} title={t(`Ещё ${rest} ${plural(rest, "заказ ждёт", "заказа ждут", "заказов ждут")} решения`, `Yana ${rest} ta buyurtma kutmoqda`)} onPress={() => orders("hold")} />
    ) : null,
    returns?.total ? (
      <Row key="returns" chevron testID="decide-returns" lead={<IconTile icon="corner-down-left" tone="pink" />} title={t("Возвраты", "Qaytarishlar")}
        subtitle={t(`${returns.total} ${plural(returns.total, "ждёт", "ждут", "ждут")} вашего ответа`, `${returns.total} tasi javobingizni kutmoqda`)} onPress={() => router.push("/returns")} />
    ) : null,
    unpaid > 0 ? (
      <Row key="money" chevron testID="decide-money" lead={<IconTile icon="dollar-sign" tone="green" />} title={t("Ждут расчёта", "Hisob-kitob kutmoqda")}
        subtitle={t(`${unpaid} ${plural(unpaid, "доставленный заказ", "доставленных заказа", "доставленных заказов")}`, `${unpaid} ta yetkazilgan buyurtma`)} onPress={() => orders("money")} />
    ) : null,
    expiry && burning > 0 ? (
      <Row key="expiry" chevron testID="decide-expiry" lead={<IconTile icon="clock" tone="orange" />} title={t("Сгорит на складе", "Muddati o'tayotgan tovar")}
        subtitle={dots(t(`${burning} ${plural(burning, "партия", "партии", "партий")}`, `${burning} ta partiya`), money(expiry.riskSale + expiry.expiredSale) + " " + unit)}
        note={expiry.expiredCount > 0 ? { text: t(`уже просрочено: ${expiry.expiredCount}`, `muddati o'tgan: ${expiry.expiredCount}`), color: colors.status.dangerInk } : undefined}
        onPress={() => router.push("/goods")} />
    ) : null,
    low.length > 0 ? (
      <Row key="low" chevron testID="decide-low" lead={<IconTile icon="package" tone="blue" />} title={t("Заканчивается товар", "Tovar tugayapti")}
        note={{ text: low.join(", "), color: colors.text.secondary, lines: 2 }} onPress={() => router.push("/goods")} />
    ) : null,
  ].filter(Boolean);

  return (
    <Block count={total > 0 ? total : undefined}>
      <Group>
        {rows.length > 0 ? rows
          // Не ответили про возвраты или расчёты — «всё разобрано» было бы догадкой.
          : countsFailed || returnsFailed ? <EmptyNote compact icon="wifi-off" tone="amber" title={t("Заказов на решение нет", "Qaror kutayotgan buyurtma yo'q")} text={t("Возвраты и расчёты проверить не удалось — потяните вниз.", "Qaytarish va hisob-kitobni tekshirib bo'lmadi — pastga torting.")} />
          : <EmptyNote compact icon="check-circle" tone="green" title={t("Всё разобрано", "Hammasi hal qilingan")} text={t("Ни один заказ вас не ждёт.", "Sizni kutayotgan buyurtma yo'q.")} />}
      </Group>
    </Block>
  );
}

function Block({ count, children }: { count?: number; children: React.ReactNode }) {
  const t = useT();
  return (
    <FadeInItem>
      <SectionHead title={t("Ждёт вашего решения", "Qaroringizni kutmoqda")} count={count === undefined ? undefined : String(count)} />
      {children}
    </FadeInItem>
  );
}
