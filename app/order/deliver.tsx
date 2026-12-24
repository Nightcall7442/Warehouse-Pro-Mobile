/**
 * Сдача заказа — одна страница на все случаи: что с товаром и что с деньгами.
 *
 * Открывается и без связи (hooks/useHandover), а отметка сперва ложится на
 * телефон (hooks/useDeliveryMark): товар отдан, деньги взяты — запись об этом
 * не должна зависеть от сети у двери магазина.
 */
import React from "react";
import { Text, View, type TextStyle } from "react-native";
import Animated from "react-native-reanimated";
import { useLocalSearchParams, useRouter } from "expo-router";
import Feather from "@expo/vector-icons/Feather";
import { HandGoods } from "../../src/components/courier/HandGoods";
import { HandMoney } from "../../src/components/courier/HandMoney";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { BottomBar } from "../../src/components/kit/BottomBar";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { Group, RowsSkeleton } from "../../src/components/kit/Group";
import { InputField } from "../../src/components/kit/InputField";
import { MiniButton } from "../../src/components/kit/MiniButton";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { TopBar } from "../../src/components/kit/TopBar";
import { StaleNote } from "../../src/components/StaleNote";
import { useHandover } from "../../src/hooks/useHandover";
import { useHandoverForm, type HandoverState } from "../../src/hooks/useHandoverForm";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useLang, useT } from "../../src/i18n";
import { dayMonth } from "../../src/lib/dates";
import type { Handover } from "../../src/lib/handover";
import { dayDate } from "../../src/lib/team-plans";
import { dots } from "../../src/lib/text";
import { formatMoney } from "../../src/store/branding";
import { useThemeColors } from "../../src/store/theme";
import { Spacing, Typography } from "../../src/theme";

const NOTES_MAX = 500;

export default function DeliverScreen() {
  const { id, back } = useLocalSearchParams<{ id: string; back?: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const t = useT();
  const { order, failed, refetch, staleAt } = useHandover(id);
  if (order && !order.closed) return <HandoverPage key={order.id} order={order} back={back === "1"} staleAt={staleAt} />;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Сдача заказа", "Buyurtmani topshirish")} subtitle={order?.orderNumber} onBack={() => router.back()} />
      <View style={{ padding: Spacing.lg }}>
        {order ? <Group><EmptyNote icon="check-circle" tone="green" title={t("Заказ уже закрыт", "Buyurtma allaqachon yopilgan")} text={t("Сдавать его не нужно.", "Uni topshirish shart emas.")} /></Group>
          : failed ? <Group><EmptyNote icon="wifi-off" tone="amber" title={t("Не удалось загрузить заказ", "Buyurtmani yuklab bo'lmadi")} text={t("Это сбой связи, а не отсутствие заказа.", "Bu aloqa uzilishi, buyurtma yo'q degani emas.")} action={t("Повторить", "Qayta urinish")} onAction={refetch} /></Group>
          : <RowsSkeleton count={4} />}
      </View>
    </View>
  );
}

function HandoverPage({ order, back, staleAt }: { order: Handover; back: boolean; staleAt: number | null }) {
  const router = useRouter();
  const colors = useThemeColors();
  const t = useT();
  const { y, onScroll } = useScrollBar();
  const hand = useHandoverForm(order, back);
  const { form, set, summary, sending, send } = hand;
  const stuck = summary.problem !== null;
  return (
    <KeyboardSpace style={{ backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Сдача заказа", "Buyurtmani topshirish")} subtitle={dots(order.shopName, order.orderNumber)} y={y} onBack={() => router.back()} />
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} style={{ flex: 1 }} contentContainerStyle={{ gap: Spacing.xl, paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: SCREEN_END }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
        {staleAt !== null ? <StaleNote at={staleAt} /> : null}
        <HandGoods items={order.items} hand={hand} />
        <HandMoney order={order} hand={hand} />
        <InputField testID="deliver-notes" label={t("Комментарий", "Izoh")} value={form.notes} onChange={notes => set({ notes })} lines={2} maxLength={NOTES_MAX} placeholder={t("Увидят агент и офис", "Agent va ofis ko'radi")} />
      </Animated.ScrollView>
      <BottomBar above={<Outcome hand={hand} />}>
        <MiniButton testID="deliver-send" tone="solid" grow height={52} busy={sending} disabled={stuck} style={stuck ? { opacity: 0.45 } : undefined} label={t("Завершить доставку", "Yetkazishni yakunlash")} onPress={() => { void send(); }} />
      </BottomBar>
    </KeyboardSpace>
  );
}

/** Что уйдёт в отметку — словами, до нажатия: отдельного «вы уверены?» после него нет. */
function Outcome({ hand: { form, summary } }: { hand: HandoverState }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const { problem, refused, owed, cash, debt } = summary;
  if (problem) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
        <Feather name="alert-circle" size={16} color={colors.status.warningInk} />
        <Text testID="deliver-blocked" accessibilityLiveRegion="polite" style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.primary }}>{problem}</Text>
      </View>
    );
  }
  const word: TextStyle = { flexGrow: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary };
  if (refused || owed <= 0) {
    return <Text testID="deliver-outcome" style={[word, { fontFamily: Typography.fontSemibold, color: colors.text.primary }]}>{refused ? t("Вернули всё — товар едет на склад", "Hammasi qaytdi — tovar omborga boradi") : t("Денег не берём: заказ оплачен", "Pul olinmaydi: buyurtma to'langan")}</Text>;
  }
  const sum: TextStyle = { fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xl, lineHeight: 27, color: colors.text.primary, fontVariant: ["tabular-nums"] };
  const line = (label: string, value: string, style?: TextStyle) => (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: Spacing.md }}>
      <Text style={word}>{label}</Text>
      <Text style={[sum, style]}>{value}</Text>
    </View>
  );
  return (
    <View testID="deliver-outcome">
      {cash > 0 ? line(t("Взяли", "Olindi"), formatMoney(cash)) : null}
      {debt > 0 ? line(form.due ? t(`В долг до ${dayMonth(dayDate(form.due), lang)}`, `Qarzga, ${dayMonth(dayDate(form.due), lang)}gacha`) : t("В долг", "Qarzga"), formatMoney(debt), cash > 0 ? { fontFamily: Typography.fontBold, fontSize: Typography.size.md, lineHeight: 21, color: colors.status.warningInk } : { color: colors.status.warningInk }) : null}
    </View>
  );
}
