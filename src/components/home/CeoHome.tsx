/**
 * Главная директора.
 *
 * Раньше директор открывал главную супервайзера: подсказки, плитки, графики.
 * Сколько сегодня наторговали, она не говорила, а заказ, который стоит до его
 * слова, подтвердить было негде. Теперь по порядку: день фирмы, новый заказ,
 * что ждёт решения, успевает ли месяц, кто должен — и только потом графики.
 */
import React from "react";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getSmartAlerts } from "../../api";
import { useLang, useT } from "../../i18n";
import { useOrderView } from "../../store/order-view";
import { ForecastCard } from "../director/ForecastCard";
import { CompanyPlate } from "./CompanyPlate";
import { Decisions } from "./Decisions";
import { HomeScroll } from "./HomeScroll";
import { MainButton } from "./MainButton";
import { MoneyRows } from "./MoneyRows";
import { DECISION_KEYS, MONEY_KEYS, OVERVIEW_KEYS } from "./money-keys";
import { LastOrders, Sales, Statuses } from "./Overview";
import { QuickTiles } from "./QuickTiles";

const KEYS = [
  ...OVERVIEW_KEYS, ...DECISION_KEYS, ["planForecast"],
  ["smartAlerts"], ["notificationCounts"], ["announcements"], ...MONEY_KEYS,
];

export function CeoHome() {
  const router = useRouter();
  const t = useT();
  const lang = useLang();
  const show = useOrderView(s => s.show);
  const { data: alerts } = useQuery({ queryKey: ["smartAlerts", lang], queryFn: () => getSmartAlerts(lang), retry: false });
  const orders = (view: "all" | "done") => { show(view); router.navigate("/(tabs)/orders"); };

  return (
    <HomeScroll title={t("Главная", "Bosh sahifa")} keys={KEYS}>
      <CompanyPlate onOrders={() => orders("all")} onDelivered={() => orders("done")} />
      <MainButton icon="plus" label={t("Новый заказ", "Yangi buyurtma")} onPress={() => router.push("/order/new")} />
      <Decisions alerts={alerts ?? []} />
      <QuickTiles items={[
        { key: "map", icon: "map-pin", tone: "green", label: t("Слежение", "Kuzatuv"), onPress: () => router.push("/team/map") },
        { key: "visits", icon: "calendar", tone: "brand", label: t("Планы", "Rejalar"), onPress: () => router.push("/team/plans") },
        { key: "norms", icon: "target", tone: "purple", label: t("Нормы", "Normalar"), onPress: () => router.push("/team/norms") },
        { key: "goods", icon: "package", tone: "blue", label: t("Товары", "Tovarlar"), onPress: () => router.push("/goods") },
      ]} />
      <ForecastCard onTeam={() => router.navigate("/(tabs)/team")} />
      <MoneyRows role="ceo" />
      <Sales />
      <Statuses />
      <LastOrders onAll={() => orders("all")} />
    </HomeScroll>
  );
}
