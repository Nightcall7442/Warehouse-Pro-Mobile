/** Главная супервайзера (день фирмы, подсказки, долги, продажи) и оператора (что решить, долги). У директора своя — CeoHome. */
import React from "react";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getSmartAlerts } from "../../api";
import { useAuthStore } from "../../store/auth";
import { useLang, useT } from "../../i18n";
import { canSeeAgentMap, canSeeSalesDashboard, isOffice } from "../../lib/tabs";
import { CompanyPlate } from "./CompanyPlate";
import { Decisions } from "./Decisions";
import { HomeScroll } from "./HomeScroll";
import { MoneyRows } from "./MoneyRows";
import { DECISION_KEYS, MONEY_KEYS, OVERVIEW_KEYS } from "./money-keys";
import { Alerts, LastOrders, Sales, Statuses } from "./Overview";
import { QuickTiles, type QuickTile } from "./QuickTiles";

const KEYS = [...OVERVIEW_KEYS, ...DECISION_KEYS, ["smartAlerts"], ["notificationCounts"], ["announcements"], ...MONEY_KEYS];

export function SupervisorHome() {
  const router = useRouter();
  const t = useT();
  const lang = useLang();
  const role = useAuthStore(s => s.user?.role);

  /*
    День фирмы, динамика продаж, статусы и последние заказы — сводка директора
    и супервайзера. Оператору сервер её не отдаёт (dashboard.* —
    supervisorQuery), и его главная показывала три пустые карточки, под
    которыми каждый раз уходили три запроса с отказом 403. Кому сводка
    положена — решает одно правило, canSeeSalesDashboard; остальным ни
    карточек, ни запросов.
  */
  const salesDashboard = canSeeSalesDashboard(role);
  const { data: alerts } = useQuery({ queryKey: ["smartAlerts", lang], queryFn: () => getSmartAlerts(lang), retry: false });

  const office = isOffice(role);
  const tiles: QuickTile[] = office ? [
    { key: "orders", icon: "clipboard", tone: "brand", label: t("Заказы", "Buyurtmalar"), onPress: () => router.navigate("/(tabs)/orders") },
    { key: "goods", icon: "package", tone: "blue", label: t("Товары", "Tovarlar"), onPress: () => router.push("/goods") },
    { key: "returns", icon: "corner-down-left", tone: "pink", label: t("Возвраты", "Qaytarishlar"), onPress: () => router.push("/returns") },
    { key: "shops", icon: "shopping-bag", tone: "purple", label: t("Магазины", "Do'konlar"), onPress: () => router.navigate("/(tabs)/shops") },
  ] : [
    { key: "plans", icon: "calendar", tone: "brand", label: t("Планы", "Rejalar"), onPress: () => router.push("/(tabs)/plans") },
    { key: "shops", icon: "shopping-bag", tone: "blue", label: t("Магазины", "Do'konlar"), onPress: () => router.push("/(tabs)/shops") },
    { key: "profile", icon: "user", tone: "pink", label: t("Профиль", "Profil"), onPress: () => router.push("/(tabs)/profile") },
  ];
  // «Слежение» — тем же правилом, что и вкладка карты: agent.getLocations стоит на supervisorQuery.
  if (canSeeAgentMap(role)) tiles.unshift({ key: "tracking", icon: "map-pin", tone: "green", label: t("Слежение", "Kuzatuv"), onPress: () => router.push("/(tabs)/tracking") });

  return (
    <HomeScroll title={t("Главная", "Bosh sahifa")} keys={KEYS}>
      {salesDashboard ? <CompanyPlate /> : null}
      {/* Удержанный заказ и возврат решает офис; супервайзеру сервер ответит отказом — ему подсказки. */}
      {office ? <Decisions alerts={alerts ?? []} /> : alerts?.length ? <Alerts items={alerts.slice(0, 4)} /> : null}
      <QuickTiles items={tiles} />
      {/*
        Долги выше графиков намеренно: динамика отвечает «как идут дела», а
        долги — «что делать сегодня». Строка ведёт на список, где первыми стоят
        самые старые.
      */}
      <MoneyRows role={role} />
      {salesDashboard ? <><Sales /><Statuses /><LastOrders /></> : null}
    </HomeScroll>
  );
}
