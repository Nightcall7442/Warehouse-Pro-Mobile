/**
 * «Долги магазинов» — к кому ехать сегодня.
 *
 * Сверху не только итог, но и возраст: миллион недельного долга и миллион
 * полугодового — разные решения. Список — от самых старых: чем дольше долг
 * висит, тем хуже он собирается. Телефон и агент стоят в строке: долг
 * закрывают звонком, и надо знать, с кого спрашивать.
 */
import React, { useCallback, useMemo, useRef, useState } from "react";
import { Text, View, type FlatList } from "react-native";
import Animated from "react-native-reanimated";
import { Redirect, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getReceivablesAging } from "../../src/api";
import { AgeBar } from "../../src/components/debts/AgeBar";
import { useDebtAge } from "../../src/components/debts/debt-words";
import { usePlateText } from "../../src/components/home/plate-text";
import { Plate } from "../../src/components/home/Plate";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { Group, GroupedCell, Row, RowsSkeleton } from "../../src/components/kit/Group";
import { MiniButton } from "../../src/components/kit/MiniButton";
import { Money } from "../../src/components/kit/Money";
import { SearchField } from "../../src/components/kit/SearchField";
import { Segmented } from "../../src/components/kit/Segmented";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { TopBar } from "../../src/components/kit/TopBar";
import { StaleNote } from "../../src/components/StaleNote";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useScrollTopOnChange } from "../../src/hooks/useScrollTopOnChange";
import { useScrollTopOnFocus } from "../../src/hooks/useScrollTopOnFocus";
import { useT } from "../../src/i18n";
import { debtorTotals, sortDebtors, type Debtor, type DebtPart } from "../../src/lib/debtors";
import { errorText } from "../../src/lib/error-text";
import { callPhone } from "../../src/lib/outside";
import { plural } from "../../src/lib/plural";
import { canSeeDebtors } from "../../src/lib/tabs";
import { dots } from "../../src/lib/text";
import { useAuthStore } from "../../src/store/auth";
import { formatMoney } from "../../src/store/branding";
import { useThemeColors } from "../../src/store/theme";
import { Spacing, Typography } from "../../src/theme";

const KEYS = [["receivablesAging"]];

export default function DebtorsScreen() {
  const role = useAuthStore(s => s.user?.role);
  // Сессия ещё читается — решать рано; кому сервер откажет — на главную, до запроса.
  if (!role) return null;
  return canSeeDebtors(role) ? <Debtors /> : <Redirect href="/" />;
}

function Debtors() {
  const t = useT();
  const router = useRouter();
  const colors = useThemeColors();
  const listRef = useRef<FlatList<Debtor>>(null);
  const { y, onScroll } = useScrollBar();
  const [search, setSearch] = useState("");
  const [part, setPart] = useState<DebtPart | null>(null);
  const [order, setOrder] = useState<"age" | "sum">("age");
  useScrollTopOnFocus(listRef);
  useScrollTopOnChange(listRef, [search, part, order]);
  useRefreshOnFocus(KEYS);
  const { control } = usePullQueries(KEYS);

  const { data, isError, error, dataUpdatedAt, refetch } = useQuery({ queryKey: ["receivablesAging"], queryFn: getReceivablesAging, retry: false });
  const totals = useMemo(() => debtorTotals(data), [data]);
  const rows = useMemo(() => sortDebtors(data?.shops ?? [], { search, part, byAmount: order === "sum" }), [data, search, part, order]);

  const renderItem = useCallback(({ item, index }: { item: Debtor; index: number }) => (
    <GroupedCell first={index === 0} last={index === rows.length - 1}><DebtorRow debtor={item} onPress={() => router.push(`/shop/${item.shop.shopId}`)} /></GroupedCell>
  ), [router, rows.length]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Долги магазинов", "Do'konlar qarzi")} y={y} onBack={() => router.back()}>
        <SearchField testID="debtors-search" value={search} onChange={setSearch} placeholder={t("Магазин или агент", "Do'kon yoki agent")} />
      </TopBar>
      <Animated.FlatList
        ref={listRef} data={rows} keyExtractor={r => String(r.shop.shopId)} renderItem={renderItem}
        onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false} initialNumToRender={14}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: SCREEN_END }}
        ListHeaderComponent={
          <View style={{ paddingTop: Spacing.xs, paddingBottom: Spacing.md, gap: Spacing.md }}>
            {isError && data ? <StaleNote at={dataUpdatedAt} /> : null}
            {!data ? (
              isError
                ? <Group><EmptyNote compact icon="wifi-off" tone="amber" title={t("Не удалось загрузить долги", "Qarzlar yuklanmadi")} text={errorText(error)} action={t("Повторить", "Qayta urinish")} onAction={() => { void refetch(); }} /></Group>
                : <RowsSkeleton count={7} lead={0} />
            ) : totals.totalDebt <= 0 ? (
              <EmptyNote icon="check-circle" tone="green" title={t("Долгов нет", "Qarz yo'q")} text={t("Ни за одним магазином долга не числится.", "Hech bir do'konda qarz yo'q.")} />
            ) : (
              <>
                <Total total={totals.totalDebt} shops={totals.debtorCount} overdue={totals.overdue} />
                <AgeBar totals={totals} value={part} onChange={setPart} />
                <Segmented value={order} onChange={setOrder} label={t("Порядок", "Tartib")} testID="debtors-order" items={[{ key: "age", label: t("Сначала старые", "Avval eskilari") }, { key: "sum", label: t("Сначала крупные", "Avval kattalari") }]} />
                {rows.length === 0 ? <EmptyNote compact icon="search" title={t("Ничего не нашлось", "Hech narsa topilmadi")} text={t("Измените поиск или срок.", "Qidiruv yoki muddatni o'zgartiring.")} /> : null}
              </>
            )}
          </View>
        }
      />
    </View>
  );
}

function Total({ total, shops, overdue }: { total: number; shops: number; overdue: number }) {
  const t = useT();
  const colors = useThemeColors();
  const { small } = usePlateText();
  return (
    <Plate>
      <Text style={small}>{t("Должны магазины", "Do'konlar qarzi")}</Text>
      <Money value={total} size={33} color={colors.hero.ink} unitColor={colors.hero.inkSoft} />
      <Text style={small}>{dots(t(`${shops} ${plural(shops, "магазин", "магазина", "магазинов")}`, `${shops} ta do'kon`), overdue > 0 && t(`старше месяца ${formatMoney(overdue)}`, `bir oydan eski ${formatMoney(overdue)}`))}</Text>
    </Plate>
  );
}

const DebtorRow = React.memo(function DebtorRow({ debtor: { shop, sum }, onPress }: { debtor: Debtor; onPress: () => void }) {
  const t = useT();
  const colors = useThemeColors();
  const age = useDebtAge();
  const { phone, oldestDays: days } = shop;
  return (
    <Row
      testID={`debtor-${shop.shopId}`} title={shop.shopName} titleLines={2} subtitle={shop.agentName ?? t("агент не назначен", "agent biriktirilmagan")} value={formatMoney(sum)}
      // Возраст неизвестен — это не ноль дней: такой долг начислен руками, без заказа.
      side={<Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, lineHeight: 18, color: days === null ? colors.text.tertiary : age.color(days) }}>{days === null ? t("без заказа", "buyurtmasiz") : t(`висит ${age.words(days)}`, `${age.words(days)}dan beri`)}</Text>}
      note={sum < shop.debt ? { text: t(`всего должен ${formatMoney(shop.debt)}`, `jami qarzi ${formatMoney(shop.debt)}`), color: colors.text.tertiary, wide: true } : undefined}
      action={phone
        ? <MiniButton tone="quiet" height={44} icon="phone" accessibilityLabel={t(`Позвонить: ${shop.shopName}`, `Qo'ng'iroq: ${shop.shopName}`)} onPress={() => callPhone(phone)} />
        : <MiniButton tone="quiet" height={44} icon="phone-off" disabled style={{ opacity: 0.4 }} accessibilityLabel={t("Телефона нет", "Telefon yo'q")} onPress={() => {}} />}
      actionWidth={44} onPress={onPress}
    />
  );
});
