/**
 * «Доставки»: рейс курьера одним списком.
 *
 * Что здесь отмечено, сперва ложится на телефон (hooks/useDeliveryMark), а сам
 * рейс открывается и без связи (hooks/useRoute).
 */
import React, { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Delivery } from "../../src/api";
import { FailReasonSheet } from "../../src/components/courier/FailReasonSheet";
import { MonthTotals } from "../../src/components/courier/MonthTotals";
import { MarkedCard, OnWayCard, ToTakeCard } from "../../src/components/courier/StopCards";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { StaleNote } from "../../src/components/StaleNote";
import { Button, EmptyState, SectionHeader } from "../../src/components/ui";
import { useDeliveryMark } from "../../src/hooks/useDeliveryMark";
import { sendMyQueue, useMyQueue } from "../../src/hooks/useMyQueue";
import { usePullRefresh } from "../../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useRoute } from "../../src/hooks/useRoute";
import { useScrollTopOnFocus } from "../../src/hooks/useScrollTopOnFocus";
import { useT } from "../../src/i18n";
import { cashProblem } from "../../src/lib/delivery-validation";
import { parseSum } from "../../src/lib/order-money";
import { plural } from "../../src/lib/plural";
import { dueOf, type Stop } from "../../src/lib/route";
import { formatMoney } from "../../src/store/branding";
import { useThemeColors } from "../../src/store/theme";
import { Spacing, Typography } from "../../src/theme";

type RouteRow =
  | { type: "header"; key: string; title: string }
  /** «Выехал по всем» — над разделом ожидающих, когда точек больше одной. */
  | { type: "take-all"; key: string }
  | { type: "marked"; key: string; stop: Stop }
  | { type: "way" | "take"; key: string; order: Delivery };

const KEYS = [["myDeliveries"], ["courierKpi"]];

export default function DeliveriesScreen() {
  useRefreshOnFocus(KEYS);
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const listRef = useRef<FlatList<RouteRow>>(null);
  useScrollTopOnFocus(listRef);

  const { orders, marked, onWay, toTake, loading, failed, staleAt } = useRoute();
  const { takeOut, takeAllOut, deliver, fail, busy } = useDeliveryMark();
  const [cash, setCash] = useState<Record<number, string>>({});
  const [failFor, setFailFor] = useState<Delivery | null>(null);
  const [leaving, setLeaving] = useState(false);

  // Сначала уходит своё, потом перечитывается рейс — уже с ним.
  const { actions } = useMyQueue();
  const { control, refreshing, onRefresh } = usePullRefresh(async () => {
    if (actions.length > 0) await sendMyQueue();
    await Promise.all(KEYS.map(queryKey => qc.refetchQueries({ queryKey, type: "active" })));
  });

  const rows = useMemo(() => {
    const list: RouteRow[] = [];
    // Отмеченные — первыми: это единственное, что человек только что сделал
    // руками, и он должен видеть, что отметка не потерялась.
    if (marked.length > 0) list.push({ type: "header", key: "h-marked", title: t("ЖДУТ ОТПРАВКИ", "YUBORISHNI KUTMOQDA") });
    for (const stop of marked) list.push({ type: "marked", key: `m-${stop.order.id}`, stop });
    if (onWay.length > 0) list.push({ type: "header", key: "h-way", title: t("В ПУТИ", "YO'LDA") });
    for (const order of onWay) list.push({ type: "way", key: `w-${order.id}`, order });
    if (toTake.length > 1) list.push({ type: "take-all", key: "take-all" });
    if (toTake.length > 0) list.push({ type: "header", key: "h-take", title: t("ОЖИДАЮТ ДОСТАВКИ", "YETKAZISHNI KUTMOQDA") });
    for (const order of toTake) list.push({ type: "take", key: `t-${order.id}`, order });
    return list;
  }, [marked, onWay, toTake, t]);

  /*
    Обработчики карточек держатся неизменными, иначе memo на карточках
    бессмысленна: новая функция перерисовывала бы весь рейс на каждую цифру.
  */
  const typeCash = useCallback((orderId: number, value: string) => setCash(prev => ({ ...prev, [orderId]: value })), []);
  const open = useCallback((order: Delivery) => router.push({ pathname: "/order/deliver", params: { id: String(order.id) } }), [router]);
  const askDeliver = useCallback((order: Delivery, typed: string) => {
    const due = dueOf(order);
    const problem = cashProblem(typed, due);
    if (problem) { Alert.alert(t("Проверьте сумму", "Summani tekshiring"), problem); return; }
    const taken = parseSum(typed) ?? 0;
    const debt = due - taken;
    // Забытая сумма уходила молча: весь заказ ложился магазину в долг.
    const money = taken > 0
      ? t(`Наличными: ${formatMoney(taken)}`, `Naqd: ${formatMoney(taken)}`) + (debt > 0 ? t(`, в долг: ${formatMoney(debt)}`, `, qarzga: ${formatMoney(debt)}`) : "")
      : due > 0 ? t(`Без денег: ${formatMoney(due)} останется в долг`, `Pulsiz: ${formatMoney(due)} qarzga qoladi`) : t("Уже оплачен", "To'langan");
    Alert.alert(t("Доставлено?", "Yetkazildimi?"), [`${order.orderNumber} → ${order.shopName ?? ""}`, money].join("\n"), [
      { text: t("Отмена", "Bekor"), style: "cancel" },
      { text: t("Да", "Ha"), onPress: () => { void deliver(order, taken); } },
    ]);
  }, [deliver, t]);
  const take = useCallback((order: Delivery) => { void takeOut(order); }, [takeOut]);

  const askTakeAll = () => {
    const n = toTake.length;
    Alert.alert(t("Выехал по всем?", "Hammasiga yo'lga chiqdingizmi?"), t(`${n} ${plural(n, "точка", "точки", "точек")} перейдут «в путь».`, `${n} ta nuqta «yo'lda»ga o'tadi.`), [
      { text: t("Отмена", "Bekor"), style: "cancel" },
      { text: t("Выехал", "Yo'lga chiqdim"), onPress: () => { setLeaving(true); void takeAllOut(toTake).finally(() => setLeaving(false)); } },
    ]);
  };

  const renderItem = ({ item }: { item: RouteRow }) => {
    switch (item.type) {
      case "header": return <SectionHeader title={item.title} />;
      case "take-all": return (
        <Button variant="primary" icon="truck" onPress={askTakeAll} loading={leaving} style={{ marginBottom: 12 }}>
          {t(`Выехал по всем (${toTake.length})`, `Hammasiga yo'lga chiqdim (${toTake.length})`)}
        </Button>
      );
      case "marked": return <MarkedCard stop={item.stop} />;
      case "way": return <OnWayCard order={item.order} cash={cash[item.order.id] ?? ""} busy={busy.get(item.order.id)} onCash={typeCash} onDeliver={askDeliver} onOpen={open} onFail={setFailFor} />;
      default: return <ToTakeCard order={item.order} busy={busy.has(item.order.id)} onTakeOut={take} />;
    }
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg.primary, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" color={colors.accent.primary} />
      </View>
    );
  }

  // Не загрузилось — это не «доставок нет»: курьер, открывший приложение в
  // подвале склада, видел «Ожидают 0», решал, что маршрут не назначили, и уезжал.
  if (failed) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg.primary, paddingTop: insets.top, justifyContent: "center", padding: Spacing.base }}>
        <EmptyState
          icon="alert-circle"
          title={t("Не удалось загрузить доставки", "Yetkazishlarni yuklab bo'lmadi")}
          description={t("Это сбой связи, а не пустой маршрут. Проверьте подключение и попробуйте снова.", "Bu aloqa uzilishi, marshrut bo'sh degani emas. Ulanishni tekshirib, qayta urinib ko'ring.")}
        />
        <Button onPress={onRefresh} loading={refreshing} style={{ marginTop: Spacing.base }}>{t("Повторить", "Qayta urinish")}</Button>
      </View>
    );
  }

  return (
    <KeyboardSpace style={{ flex: 1, backgroundColor: colors.bg.primary, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: Spacing.base, paddingBottom: Spacing.md, paddingTop: Spacing.sm }}>
        <Text style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xxl, color: colors.text.primary }}>{t("Доставки", "Yetkazishlar")}</Text>
        <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.muted, marginTop: 2 }}>
          {t(`Ожидают ${toTake.length} · В пути ${onWay.length}`, `Kutmoqda ${toTake.length} · Yo'lda ${onWay.length}`)}
        </Text>
        {staleAt !== null && <StaleNote at={staleAt} />}
      </View>
      <FlatList
        ref={listRef} data={rows} keyExtractor={row => row.key} renderItem={renderItem}
        style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.base, paddingBottom: insets.bottom + 100 }}
        // Иначе первое касание после ввода суммы только убирает клавиатуру, и
        // «Доставлено» приходится нажимать дважды.
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false} refreshControl={control}
        // Итоги месяца — под рейсом: первая точка маршрута должна быть видна сразу.
        ListFooterComponent={<MonthTotals />}
        ListEmptyComponent={<EmptyState icon="truck" title={orders?.length ? t("Маршрут пройден", "Marshrut yakunlandi") : t("Нет заказов на доставку", "Yetkaziladigan buyurtma yo'q")} />}
      />
      <FailReasonSheet order={failFor} onCancel={() => setFailFor(null)} onConfirm={(order, reason) => { setFailFor(null); void fail(order, reason); }} />
    </KeyboardSpace>
  );
}
