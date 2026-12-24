import { useMemo } from "react";
import { View, Text, ScrollView, Pressable } from "react-native";
import { useRouter } from "expo-router";
import Feather from "@expo/vector-icons/Feather";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors, useThemeStore } from "../../src/store/theme";
import { Typography, Spacing, Radii, soft } from "../../src/theme";
import { Card, Button, EmptyState } from "../../src/components/ui";
import { QueryState } from "../../src/components/QueryState";
import { QueuedSales } from "../../src/components/QueuedSales";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { getMyVans, getVanDay, getVanDebts } from "../../src/api";
import { formatMoney } from "../../src/store/branding";
import { afterQueued, useMyQueuedSales } from "../../src/store/van-queue";
import { formatQty } from "../../src/lib/units";
import { plural } from "../../src/lib/plural";
import { useT } from "../../src/i18n";

/**
 * Моя машина: что в кузове, что продал и сколько сдать вечером.
 *
 * Загрузку и вечерний расчёт проводит склад; водитель здесь видит те же
 * числа, что оператор, — чтобы недостача не стала для него новостью.
 */
export default function VanScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const { control } = usePullQueries([["van"]]);

  const vans = useQuery({ queryKey: ["van", "list"], queryFn: getMyVans, retry: false });
  const van = vans.data?.[0] ?? null;
  const day = useQuery({ queryKey: ["van", "day", van?.id], queryFn: () => getVanDay(van!.id), enabled: !!van, retry: false, refetchOnMount: "always" });
  const debts = useQuery({ queryKey: ["van", "debts"], queryFn: getVanDebts, enabled: !!van, retry: false });

  const queued = useMyQueuedSales(van?.id ?? 0);
  // Проданное без связи из кузова уже ушло, хотя сервер о нём ещё не знает.
  const stock = useMemo(() => afterQueued(day.data?.lines ?? [], queued).filter((l) => l.onHand > 0), [day.data, queued]);
  const unsentCash = queued.reduce((sum, s) => sum + (s.method === "cash" ? s.paid : 0), 0);
  const sales = day.data?.sales ?? [];
  const totals = day.data?.totals;
  const debt = debts.data?.people[0]?.balance ?? 0;
  const label = { fontFamily: Typography.fontSemibold, fontSize: Typography.size.xs, letterSpacing: 0.6, color: colors.text.tertiary };
  const small = { fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.text.tertiary, marginTop: 2 };
  const PAY: Record<string, string> = { cash: t("наличные", "naqd"), card: t("карта", "karta"), transfer: t("перевод", "o'tkazma"), debt: t("в долг", "qarzga") };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <View style={{
        paddingTop: insets.top + 8, paddingBottom: 12, paddingHorizontal: Spacing.lg,
        backgroundColor: colors.bg.secondary, flexDirection: "row", alignItems: "center", gap: Spacing.md, ...soft(isDark).raisedSm,
      }}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("Назад", "Orqaga")}
          style={{ width: 36, height: 36, borderRadius: Radii.lg, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.card, ...soft(isDark).raisedSm }}>
          <Feather name="arrow-left" size={18} color={colors.text.primary} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xxl, color: colors.text.primary }}>{van ? van.name : t("Моя машина", "Mening mashinam")}</Text>
          {van?.plate ? <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.secondary, marginTop: 2 }}>{van.plate}</Text> : null}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: Spacing.lg, paddingBottom: insets.bottom + Spacing.xxl, gap: Spacing.lg }}
        refreshControl={control}
      >
        <QueryState query={vans} what={t("машина", "mashina")}>
          {!van ? (
            <EmptyState icon="truck" title={t("Машина не назначена", "Mashina tayinlanmagan")} description={t("Водителя назначает директор", "Haydovchini direktor tayinlaydi")} />
          ) : (
            <QueryState query={day} what={t("данные машины", "mashina ma'lumotlari")}>
              {totals ? (
                <Card>
                  <Text style={label}>{t("СДАТЬ НАЛИЧНЫМИ", "NAQD TOPSHIRISH")}</Text>
                  <Text style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xxl, color: totals.cash > 0 ? colors.status.warning : colors.text.tertiary }} testID="van-cash">{formatMoney(totals.cash)}</Text>
                  {unsentCash > 0 ? <Text style={{ ...small, color: colors.status.warningInk }} testID="van-unsent-cash">{t(`и ещё ${formatMoney(unsentCash)} — продажи ждут отправки`, `va yana ${formatMoney(unsentCash)} — sotuvlar yuborishni kutmoqda`)}</Text> : null}
                  <Text style={small}>{t("продано", "sotildi")} {formatMoney(totals.total)} · {t(`${totals.count} ${plural(totals.count, "продажа", "продажи", "продаж")}`, `${totals.count} ta sotuv`)}</Text>
                  {totals.nonCash > 0 ? <Text style={small}>{t("картой и переводом", "karta va o'tkazma")} {formatMoney(totals.nonCash)}</Text> : null}
                  {totals.credit > 0 ? <Text style={small}>{t("в долг магазинам", "do'konlar qarziga")} {formatMoney(totals.credit)}</Text> : null}
                  {debt > 0 ? <Text style={{ ...small, color: colors.status.danger }} testID="van-debt">{t("ваш долг за недостачу товара", "tovar kamomadi bo'yicha qarzingiz")} {formatMoney(debt)}</Text> : null}
                  <Button variant="primary" fullWidth icon="shopping-bag" style={{ marginTop: Spacing.lg }} disabled={!stock.some((l) => l.sellable > 0)} onPress={() => router.push({ pathname: "/van/sell", params: { vanId: String(van.id) } })}>
                    {t("Продать с машины", "Mashinadan sotish")}
                  </Button>
                </Card>
              ) : null}

              {queued.length > 0 ? <View style={{ marginTop: Spacing.lg }}><QueuedSales vanId={van.id} /></View> : null}

              <View>
                <Text style={{ ...label, marginTop: Spacing.lg, marginBottom: Spacing.sm, paddingHorizontal: 2 }}>{t("ОСТАТОК В МАШИНЕ", "MASHINADAGI QOLDIQ")}</Text>
                {stock.length === 0 ? (
                  <EmptyState icon="package" title={t("Машина пуста", "Mashina bo'sh")} description={t("Загрузку проводит склад", "Yuklashni ombor o'tkazadi")} />
                ) : stock.map((l) => (
                  <Card key={l.productId} style={{ marginBottom: Spacing.sm, padding: Spacing.lg }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.text.primary }}>{l.name}</Text>
                        <Text style={small}>{t("загружено", "yuklangan")} {formatQty(l.loaded)} · {t("продано", "sotildi")} {formatQty(l.sold)}</Text>
                        {l.sellable < l.onHand ? <Text style={{ ...small, color: colors.status.danger }}>{t("просрочено, не продавать:", "muddati o'tgan, sotmang:")} {formatQty(l.onHand - l.sellable)}</Text> : null}
                      </View>
                      <Text style={{ fontFamily: Typography.fontMono, fontSize: Typography.size.lg, color: colors.text.primary }}>{formatQty(l.onHand)}</Text>
                    </View>
                  </Card>
                ))}
              </View>

              {sales.length > 0 ? (
                <View>
                  <Text style={{ ...label, marginTop: Spacing.lg, marginBottom: Spacing.sm, paddingHorizontal: 2 }}>{t("ПРОДАЖИ", "SOTUVLAR")}</Text>
                  {sales.map((s) => (
                    <Card key={s.id} style={{ marginBottom: Spacing.sm, padding: Spacing.lg }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.text.primary }}>{s.shopName}</Text>
                          <Text style={small}>{s.orderNumber} · {PAY[s.paymentMethod ?? ""] ?? "—"}{s.credit > 0 && s.paymentMethod !== "debt" ? " · " + t("в долг", "qarzga") + " " + formatMoney(s.credit) : ""}</Text>
                        </View>
                        <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.base, color: colors.text.primary }}>{formatMoney(s.total)}</Text>
                      </View>
                    </Card>
                  ))}
                </View>
              ) : null}
            </QueryState>
          )}
        </QueryState>
      </ScrollView>
    </View>
  );
}
