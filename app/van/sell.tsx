import { useState } from "react";
import { View, Text, ScrollView, Pressable, TextInput, KeyboardAvoidingView, Platform } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { useThemeColors, useThemeStore } from "../../src/store/theme";
import { Typography, Spacing, Radii, soft } from "../../src/theme";
import { Card, Button, SearchInput, EmptyState } from "../../src/components/ui";
import { QueryState } from "../../src/components/QueryState";
import { getVanDay, getVanShops, getVanQuote, vanSale, type VanDayLine, type VanShop } from "../../src/api";
import { formatMoney } from "../../src/store/branding";
import { formatQty } from "../../src/lib/units";
import { parseAmount } from "../../src/lib/order-money";
import { errorText } from "../../src/lib/error-text";
import { notify } from "../../src/store/toast";
import { useT } from "../../src/i18n";

/**
 * Продажа с машины: магазин → количество → чем заплатили → «Продать».
 *
 * Сумму считает сервер (van.quote): у магазина может быть свой прайс-лист.
 * Курьер называет её вслух и берёт деньги, поэтому до ответа сервера кнопка
 * закрыта, а сервер откажет, если цена с тех пор изменилась.
 *
 * Ключ повтора рождается вместе с экраном: второе нажатие при плохой связи
 * не продаст дважды.
 */
type Method = "cash" | "card" | "transfer" | "debt";
const clean = (v: string) => v.replace(",", ".").replace(/[^\d.]/g, "");

export default function VanSellScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { isDark } = useThemeStore();
  const t = useT();
  const qc = useQueryClient();
  const { vanId: vanIdParam } = useLocalSearchParams<{ vanId: string }>();
  const vanId = Number(vanIdParam);

  const [search, setSearch] = useState("");
  const [shop, setShop] = useState<VanShop | null>(null);
  const [qty, setQty] = useState<Record<number, string>>({});
  const [method, setMethod] = useState<Method>("cash");
  const [paid, setPaid] = useState("");
  const [idempotencyKey] = useState(() => `van-${vanId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  const day = useQuery({ queryKey: ["van", "day", vanId], queryFn: () => getVanDay(vanId), enabled: vanId > 0, retry: false, refetchOnMount: "always" });
  const shops = useQuery({ queryKey: ["van", "shops", search.trim()], queryFn: () => getVanShops(search.trim() || undefined), enabled: !shop, retry: false });
  const stock = (day.data?.lines ?? []).filter((l) => l.onHand > 0);
  const count = (id: number) => parseAmount(qty[id]);
  const lines = stock.filter((l) => count(l.productId) > 0);
  const over = lines.find((l) => count(l.productId) > l.sellable);
  const items = lines.map((l) => ({ productId: l.productId, quantity: count(l.productId) }));
  const canQuote = !!shop && items.length > 0 && !over;
  const quote = useQuery({ queryKey: ["van", "quote", vanId, shop?.id, items], queryFn: () => getVanQuote({ vanId, shopId: shop!.id, items }), enabled: canQuote, retry: false, staleTime: 0 });
  // Пока сервер не посчитал — «неизвестно», а не ноль.
  const total = items.length ? (canQuote ? quote.data?.total : undefined) : 0;
  const price = new Map((quote.data?.lines ?? []).map((l) => [l.productId, l.price] as const));
  const paidNow = method === "debt" ? 0 : paid === "" ? total ?? 0 : parseAmount(paid);
  const credit = Math.max(0, (total ?? 0) - paidNow);
  const set = (l: VanDayLine, n: number) => setQty((q) => ({ ...q, [l.productId]: n > 0 ? String(Math.min(l.sellable, n)) : "" }));

  const sale = useMutation({
    mutationFn: () => vanSale({ vanId, shopId: shop!.id, items, paymentMethod: method, paidAmount: paidNow, expectedTotal: total!, idempotencyKey }),
    onSuccess: (r) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      notify.success(t(`Продано: ${r.orderNumber}, ${formatMoney(r.total)}`, `Sotildi: ${r.orderNumber}, ${formatMoney(r.total)}`));
      for (const key of ["van", "myCash", "myOrders"]) qc.invalidateQueries({ queryKey: [key] });
      router.back();
    },
    onError: (e) => { notify.error(errorText(e)); day.refetch(); if (canQuote) quote.refetch(); },
  });

  const label = { fontFamily: Typography.fontSemibold, fontSize: Typography.size.xs, letterSpacing: 0.6, color: colors.text.tertiary, marginBottom: Spacing.sm, paddingHorizontal: 2 };
  const METHODS: Array<[Method, string]> = [["cash", t("Наличные", "Naqd")], ["card", t("Карта", "Karta")], ["transfer", t("Перевод", "O'tkazma")], ["debt", t("В долг", "Qarzga")]];
  const canSubmit = canQuote && total != null && !quote.isFetching && !sale.isPending && paidNow <= total && (method === "debt" || paidNow > 0);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <View style={{
        paddingTop: insets.top + 8, paddingBottom: 12, paddingHorizontal: Spacing.lg,
        backgroundColor: colors.bg.secondary, flexDirection: "row", alignItems: "center", gap: Spacing.md, ...soft(isDark).raisedSm,
      }}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("Назад", "Orqaga")}
          style={{ width: 36, height: 36, borderRadius: Radii.lg, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.card, ...soft(isDark).raisedSm }}>
          <Feather name="arrow-left" size={18} color={colors.text.primary} />
        </Pressable>
        <Text style={{ flex: 1, fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xxl, color: colors.text.primary }}>{t("Продажа с машины", "Mashinadan sotuv")}</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.lg }} keyboardShouldPersistTaps="handled">
        <View>
          <Text style={label}>{t("МАГАЗИН", "DO'KON")}</Text>
          {shop ? (
            <Card variant="accent" style={{ padding: Spacing.lg }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary }}>{shop.name}</Text>
                  {Number(shop.debt) > 0 ? <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.status.warning, marginTop: 2 }}>{t("долг", "qarz")} {formatMoney(Number(shop.debt))}</Text> : null}
                </View>
                <Pressable onPress={() => setShop(null)} hitSlop={12} accessibilityRole="button"><Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, color: colors.brand.primary }}>{t("Сменить", "Almashtirish")}</Text></Pressable>
              </View>
            </Card>
          ) : (
            <>
              <SearchInput value={search} onChangeText={setSearch} placeholder={t("Название магазина или владелец", "Do'kon nomi yoki egasi")} />
              <QueryState query={shops} what={t("магазины", "do'konlar")}>
                <View style={{ marginTop: Spacing.sm }}>
                  {(shops.data ?? []).slice(0, 8).map((s) => (
                    <Card key={s.id} style={{ marginBottom: Spacing.sm, padding: Spacing.md }} onPress={() => { setShop(s); Haptics.selectionAsync().catch(() => {}); }}>
                      <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.text.primary }}>{s.name}</Text>
                      {s.ownerName || s.address ? <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.text.tertiary, marginTop: 2 }}>{[s.ownerName, s.address].filter(Boolean).join(" · ")}</Text> : null}
                    </Card>
                  ))}
                  {shops.data?.length === 0 ? <EmptyState icon="search" title={t("Ничего не найдено", "Hech narsa topilmadi")} /> : null}
                </View>
              </QueryState>
            </>
          )}
        </View>

        <View>
          <Text style={label}>{t("ТОВАР В МАШИНЕ", "MASHINADAGI TOVAR")}</Text>
          <QueryState query={day} what={t("остаток машины", "mashina qoldig'i")}>
            {stock.length === 0 ? <EmptyState icon="package" title={t("Машина пуста", "Mashina bo'sh")} /> : stock.map((l) => {
              const n = count(l.productId);
              const step = { width: 40, height: 40, borderRadius: Radii.md, alignItems: "center" as const, justifyContent: "center" as const, ...soft(isDark).raisedSm };
              return (
                <Card key={l.productId} variant={n > 0 ? "accent" : "default"} style={{ marginBottom: Spacing.sm, padding: Spacing.md }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={2} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.text.primary }}>{l.name}</Text>
                      <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: n > l.sellable ? colors.status.danger : colors.text.tertiary, marginTop: 2 }}>{formatMoney(price.get(l.productId) ?? l.unitPrice)} · {t("есть", "bor")} {formatQty(l.sellable)}</Text>
                    </View>
                    <Pressable onPress={() => set(l, n - 1)} disabled={n <= 0} accessibilityRole="button" accessibilityLabel={t("Меньше", "Kamroq")} hitSlop={6} style={{ ...step, backgroundColor: colors.bg.card, opacity: n <= 0 ? 0.4 : 1 }}>
                      <Feather name="minus" size={16} color={colors.text.primary} />
                    </Pressable>
                    <TextInput value={qty[l.productId] ?? ""} placeholder="0" placeholderTextColor={colors.text.muted} keyboardType="decimal-pad" accessibilityLabel={l.name} testID={`van-sale-qty-${l.productId}`}
                      onChangeText={(v) => setQty((q) => ({ ...q, [l.productId]: clean(v) }))}
                      style={{ width: 60, height: 40, textAlign: "center", fontFamily: Typography.fontMono, fontSize: Typography.size.md, color: colors.text.primary, backgroundColor: colors.bg.input, borderRadius: Radii.md, ...soft(isDark).insetSm }} />
                    <Pressable onPress={() => set(l, n + 1)} disabled={n >= l.sellable} accessibilityRole="button" accessibilityLabel={t("Больше", "Ko'proq")} hitSlop={6} testID={`van-sale-plus-${l.productId}`} style={{ ...step, backgroundColor: colors.brand.primary, opacity: n >= l.sellable ? 0.4 : 1 }}>
                      <Feather name="plus" size={16} color={colors.brand.ink} />
                    </Pressable>
                  </View>
                </Card>
              );
            })}
          </QueryState>
        </View>

        <View>
          <Text style={label}>{t("ОПЛАТА", "TO'LOV")}</Text>
          <Card>
            <View style={{ flexDirection: "row", gap: Spacing.sm, flexWrap: "wrap" }}>
              {METHODS.map(([k, name]) => {
                const active = method === k;
                return (
                  <Pressable key={k} onPress={() => { setMethod(k); setPaid(""); }} accessibilityRole="button" accessibilityState={{ selected: active }} testID={`van-sale-method-${k}`}
                    style={{ flexGrow: 1, paddingVertical: 12, paddingHorizontal: Spacing.md, borderRadius: Radii.lg, alignItems: "center", backgroundColor: active ? colors.brand.primary : colors.bg.card, ...(active ? soft(isDark).inset : soft(isDark).raisedSm) }}>
                    <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, color: active ? colors.brand.ink : colors.text.secondary }}>{name}</Text>
                  </Pressable>
                );
              })}
            </View>
            {method !== "debt" ? (
              <View style={{ marginTop: Spacing.md }}>
                <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.text.tertiary, marginBottom: 4 }}>{t("Заплатил сейчас (пусто — всю сумму)", "Hozir to'ladi (bo'sh — butun summa)")}</Text>
                <TextInput value={paid} onChangeText={(v) => setPaid(clean(v))} keyboardType="decimal-pad" placeholder={total ? String(total) : "0"} placeholderTextColor={colors.text.muted} testID="van-sale-paid"
                  style={{ fontFamily: Typography.fontMono, fontSize: Typography.size.lg, color: colors.text.primary, backgroundColor: colors.bg.input, borderRadius: Radii.lg, paddingVertical: 10, paddingHorizontal: Spacing.md, ...soft(isDark).inset }} />
              </View>
            ) : null}
            {credit > 0 ? <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.status.warning, marginTop: Spacing.sm }}>{t("в долг магазина", "do'kon qarziga")} {formatMoney(credit)}</Text> : null}
          </Card>
        </View>
      </ScrollView>

      <View style={{ padding: Spacing.lg, paddingBottom: insets.bottom + Spacing.md, backgroundColor: colors.bg.secondary, ...soft(isDark).raisedLg }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: Spacing.sm }}>
          <Text style={{ flex: 1, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: over || quote.isError ? colors.status.danger : colors.text.secondary }}>
            {over ? over.name + ": " + t("есть только", "faqat bor") + " " + formatQty(over.sellable) : quote.isError ? errorText(quote.error) : lines.length + " " + t("поз.", "poz.")}
          </Text>
          <Text style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xl, color: colors.text.primary }} testID="van-sale-total">{total == null ? "…" : formatMoney(total)}</Text>
        </View>
        <Button variant="primary" fullWidth icon="check" disabled={!canSubmit} loading={sale.isPending} onPress={() => sale.mutate()}>
          {t("Продать", "Sotish")}
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
}
