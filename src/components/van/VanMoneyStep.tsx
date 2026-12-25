/** Шаг третий: проверить набранное, взять деньги, продать. */
import React, { useMemo, useState } from "react";
import { Text, View, type TextStyle } from "react-native";
import Animated from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import { useScrollBar } from "../../hooks/useScrollBar";
import type { VanSaleForm } from "../../hooks/useVanSaleForm";
import { useT } from "../../i18n";
import { plural } from "../../lib/plural";
import { formatAmount, formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { GivenMoney } from "../courier/GivenMoney";
import { AmountWindow } from "../goods/AmountWindow";
import { BottomBar } from "../kit/BottomBar";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, Row, SectionHead } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { ShopAvatar } from "../kit/ShopAvatar";
import { TopBar } from "../kit/TopBar";
import { OrderLineCard } from "../order/new/OrderLineCard";
import { FitText } from "../kit/FitText";

export function VanMoneyStep({ sale }: { sale: VanSaleForm }) {
  const { shop, goods, lines, form, set, money, total, problem, ready, selling } = sale;
  const t = useT();
  const colors = useThemeColors();
  const { y, onScroll } = useScrollBar();
  const [typing, setTyping] = useState<number | null>(null);
  const byId = useMemo(() => new Map(goods?.map(p => [p.id, p])), [goods]);
  const debt = Number(shop?.debt ?? 0);
  const limit = shop?.creditLimit == null ? null : Number(shop.creditLimit);
  // Без связи отказ придёт, когда товар уже отдан, — предупреждаем до. Считает всё равно сервер.
  const overLimit = limit !== null && money.credit > 0 && debt + money.credit > limit;
  const word: TextStyle = { fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary };
  const sum: TextStyle = { fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xl, lineHeight: 27, color: colors.text.primary, fontVariant: ["tabular-nums"] };

  return (
    <>
      <TopBar title={t("Продажа с машины", "Mashinadan sotuv")} y={y} onBack={sale.back} />
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xl, gap: Spacing.xl }}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
        {shop ? (
          <Group testID="van-sale-for">
            <Row testID="van-shop-change" onPress={() => sale.go("shop")} accessibilityLabel={t(`${shop.name}. Сменить магазин`, `${shop.name}. Do'konni o'zgartirish`)} title={shop.name} titleLines={2} subtitle={shop.address || shop.ownerName}
              note={debt > 0 ? { text: t(`Долг ${formatMoney(debt)}`, `Qarz ${formatMoney(debt)}`), color: colors.status.dangerInk, lines: 2 } : undefined}
              lead={<ShopAvatar id={shop.id} name={shop.name} photo={shop.photoUrl} />}
              side={<Text maxFontSizeMultiplier={1.1} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.accent.primary }}>{t("Сменить", "O'zgartirish")}</Text>} />
          </Group>
        ) : null}

        <View>
          <SectionHead title={t("Товары", "Tovarlar")} count={lines.length ? String(lines.length) : undefined} action={lines.length ? t("Добавить", "Qo'shish") : undefined} onAction={() => sale.go("goods")} />
          <Group>
            {lines.length > 0
              ? lines.map(l => <OrderLineCard key={l.productId} line={l} photo={byId.get(l.productId)?.photoUrl} onStep={sale.step} onType={setTyping} onDrop={sale.drop} />)
              : <EmptyNote compact icon="shopping-bag" title={t("Ничего не набрано", "Hech narsa tanlanmagan")} action={t("Выбрать товары", "Tovar tanlash")} onAction={() => sale.go("goods")} />}
          </Group>
        </View>

        {lines.length > 0 ? (
          <View>
            <SectionHead title={t("Деньги", "Pul")} />
            <View style={{ gap: Spacing.md }}>
              <GivenMoney tag="van-sale" owed={total} given={form.given} sum={form.sum} way={form.way} sumProblem={money.sumProblem} onChange={set} />
              {overLimit ? (
                <Text testID="van-sale-limit" style={{ marginLeft: Spacing.xs, fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.status.warningInk }}>
                  {t(`Долг магазина станет ${formatAmount(debt + money.credit)}, а лимит — ${formatAmount(limit)}. Продажу могут не принять.`, `Do'kon qarzi ${formatAmount(debt + money.credit)} bo'ladi, limiti esa ${formatAmount(limit)}. Sotuv qabul qilinmasligi mumkin.`)}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}
      </Animated.ScrollView>

      <BottomBar above={<>
        {lines.length > 0 ? (
          <View>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: Spacing.md }}>
              <Text numberOfLines={1} style={word}>{t(`${lines.length} ${plural(lines.length, "товар", "товара", "товаров")}`, `${lines.length} xil tovar`)}</Text>
              <FitText side="right" box={{ flex: 1 }} testID="van-sale-total" accessibilityLiveRegion="polite" style={sum}>{total === null ? "…" : formatMoney(total)}</FitText>
            </View>
            {/* Сколько уйдёт в долг — словами до нажатия: вечером за эти деньги спросят водителя. */}
            {total !== null && money.credit > 0 && !money.problem ? (
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: Spacing.md }}>
                <Text style={word}>{t("в долг магазину", "do'kon qarziga")}</Text>
                <FitText side="right" box={{ flex: 1 }} testID="van-sale-credit" style={[sum, { fontFamily: Typography.fontBold, fontSize: Typography.size.md, lineHeight: 21, color: colors.status.warningInk }]}>{formatMoney(money.credit)}</FitText>
              </View>
            ) : null}
          </View>
        ) : null}
        {problem ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
            <Feather name="alert-circle" size={16} color={colors.status.warningInk} />
            <Text testID="van-sale-note" accessibilityLiveRegion="polite" style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.primary }}>{problem}</Text>
            {sale.askAgain ? <MiniButton testID="van-sale-again" tone="brand" height={40} busy={sale.asking} label={t("Повторить", "Qayta urinish")} onPress={sale.askAgain} /> : null}
          </View>
        ) : null}
      </>}>
        <MiniButton testID="van-sale-submit" tone="solid" grow height={52} busy={selling} disabled={!ready} style={ready ? undefined : { opacity: 0.45 }} label={t("Продать", "Sotish")} onPress={() => { void sale.submit(); }} />
      </BottomBar>

      <AmountWindow product={typing === null ? null : byId.get(typing) ?? null} value={typing === null ? 0 : sale.values.get(typing) ?? 0} onSave={sale.put} onClose={() => setTyping(null)} />
    </>
  );
}
