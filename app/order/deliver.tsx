/**
 * Сдача заказа: сколько заплатили, что вернули, когда отдадут остаток.
 *
 * Открывается и без связи (hooks/useHandover), а отметка сперва ложится на
 * телефон (hooks/useDeliveryMark): товар отдан, деньги взяты — запись об этом
 * не должна зависеть от сети у двери магазина.
 */
import React, { useMemo, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import Feather from "@expo/vector-icons/Feather";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addDays } from "date-fns/addDays";
import { format } from "date-fns/format";
import { PressableScale } from "../../src/components/Animated";
import { outcomeColor, outcomeLabel, useFieldStyle, type Outcome, type PayWay } from "../../src/components/courier/handover";
import { FieldLabel, HandoverCard, ItemsCard, OutcomeCard, PaymentCard, ReturnCard } from "../../src/components/courier/HandoverCards";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { StaleNote } from "../../src/components/StaleNote";
import { Button } from "../../src/components/ui";
import { useCloseScreen } from "../../src/hooks/useCloseScreen";
import { useDeliveryMark } from "../../src/hooks/useDeliveryMark";
import { useHandover } from "../../src/hooks/useHandover";
import { useLeaveGuard } from "../../src/hooks/useLeaveGuard";
import { useT } from "../../src/i18n";
import { validateDeliveryForm } from "../../src/lib/delivery-validation";
import { readDueDate } from "../../src/lib/due-date";
import { clampQty, dueNow, keptAfterReturn, parseAmount, parseSum, sumText } from "../../src/lib/order-money";
import { plural } from "../../src/lib/plural";
import { formatMoney } from "../../src/store/branding";
import { useThemeColors } from "../../src/store/theme";
import { Radii, Typography } from "../../src/theme";

export default function DeliverScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const field = useFieldStyle();
  const close = useCloseScreen();
  const { order, failed, refetch, staleAt } = useHandover(id);
  const { complete, busy } = useDeliveryMark();
  const sending = busy.has(Number(id));

  const [result, setResult] = useState<Outcome>("paid");
  const [paidAmount, setPaidAmount] = useState("");
  const [way, setWay] = useState<PayWay>("cash");
  const [due, setDue] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [returned, setReturned] = useState<Record<number, string>>({});

  const typed = Boolean(paidAmount || due || reason || notes) || Object.values(returned).some(v => parseAmount(v) > 0);
  const leave = useLeaveGuard(typed && !sending);

  const returnedItems = useMemo(() => (order?.items ?? [])
    .map(item => ({ itemId: item.id, returnedQty: clampQty(returned[item.id], Number(item.quantity)) }))
    .filter(r => r.returnedQty > 0), [order, returned]);

  if (!order) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg.primary, paddingTop: insets.top + 8 }}>
        <BackButton onPress={() => router.back()} />
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: 24 }}>
          {failed ? (
            <>
              <Feather name="wifi-off" size={32} color={colors.text.muted} />
              <Text style={{ color: colors.text.primary, fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, marginTop: 12, textAlign: "center" }}>{t("Не удалось загрузить заказ", "Buyurtmani yuklab bo'lmadi")}</Text>
              <Text style={{ color: colors.text.secondary, fontSize: Typography.size.sm, marginTop: 6, textAlign: "center" }}>{t("Это сбой связи, а не отсутствие заказа.", "Bu aloqa uzilishi, buyurtma yo'q degani emas.")}</Text>
              <Button variant="primary" icon="refresh-cw" onPress={refetch} style={{ marginTop: 16, minWidth: 160 }}>{t("Повторить", "Qayta urinish")}</Button>
            </>
          ) : <ActivityIndicator size="large" color={colors.accent.primary} />}
        </View>
      </View>
    );
  }

  /*
    Сколько стоит то, что магазин оставил, и сколько из этого ещё взять:
    предоплата уже принята. Экран слал полную сумму, и «оплачен полностью» при
    предоплате сервер отклонял — принять остаток было нечем.
  */
  const total = Number(order.total) || 0;
  const kept = result === "partial_returned" ? keptAfterReturn(order, returned) : total;
  const prepaid = parseAmount(order.paidTotal);
  const owed = dueNow(kept, prepaid);
  const paid = parseSum(paidAmount) ?? 0;
  const debt = result === "paid" ? 0 : Math.max(0, owed - paid);
  const takesMoney = result !== "returned";
  const takesGoods = result === "returned" || result === "partial_returned";
  // Срок спрашиваем, когда остаётся долг. Набранный до смены исхода уходил и с
  // полным возвратом, а его сервер со сроком долга не принимает.
  const asksDue = result === "partial_paid" || (result === "partial_returned" && debt > 0);

  // Поле хранит набранное как есть: «1,» — это начало «1,5», а пересчёт в число
  // на каждом нажатии стирал запятую, и дробный возврат не вводился.
  const typeReturned = (itemId: number, max: number, value: string) => {
    if (!/^\d*[.,]?\d{0,2}$/.test(value)) return;
    setReturned(prev => ({ ...prev, [itemId]: parseAmount(value) > max ? String(max) : value }));
  };
  const stepReturned = (itemId: number, max: number, step: number) => {
    setReturned(prev => ({ ...prev, [itemId]: String(Math.round(clampQty(clampQty(prev[itemId], max) + step, max) * 100) / 100) }));
  };

  const submit = () => {
    if (sending) return;
    const problem = validateDeliveryForm({ result, paidAmount, orderTotal: total, dueTotal: owed, returnedItemsCount: returnedItems.length, keptTotal: owed });
    if (problem) { Alert.alert(t("Проверьте, пожалуйста", "Tekshirib ko'ring"), problem); return; }
    const promised = asksDue ? readDueDate(due, order.graceDays) : { due: null, problem: null };
    if (promised.problem) { Alert.alert(t("Проверьте срок доплаты", "To'lov muddatini tekshiring"), promised.problem); return; }

    const n = returnedItems.length;
    const inDebt = debt > 0 ? t(`, долг ${formatMoney(debt)}`, `, qarz ${formatMoney(debt)}`) : "";
    const summary: Record<Outcome, string> = {
      paid: t(`100% оплата: ${formatMoney(owed)}`, `100% to'lov: ${formatMoney(owed)}`),
      partial_paid: t(`Оплата: ${formatMoney(paid)}`, `To'lov: ${formatMoney(paid)}`) + inDebt,
      returned: t("Полный возврат — товар вернётся на склад", "To'liq qaytarish — tovar omborga qaytadi"),
      partial_returned: t(`Возврат: ${n} ${plural(n, "позиция", "позиции", "позиций")}; оплата ${formatMoney(paid)}`, `Qaytarish: ${n} ta pozitsiya; to'lov ${formatMoney(paid)}`) + inDebt,
    };
    const send = async () => {
      const saved = await complete(order, {
        orderId: order.id,
        result,
        paidAmount: result === "paid" ? sumText(owed) : takesMoney ? sumText(paid) : undefined,
        paymentMethod: way,
        debtDueDate: promised.due ?? undefined,
        returnReason: takesGoods && reason ? reason : undefined,
        returnedItems: result === "partial_returned" ? returnedItems : undefined,
        notes: notes.trim() || undefined,
      }, t(`Доставка: ${outcomeLabel(t, result)}`, `Yetkazish: ${outcomeLabel(t, result)}`));
      // Не записалось или не принято — форма остаётся: закрытый экран курьер
      // прочитал бы как «всё в порядке».
      if (!saved) return;
      leave();
      close();
    };
    Alert.alert(t("Подтверждение доставки", "Yetkazishni tasdiqlash"), summary[result], [
      { text: t("Отмена", "Bekor"), style: "cancel" },
      { text: t("Подтвердить", "Tasdiqlash"), onPress: () => { void send(); } },
    ]);
  };

  return (
    <KeyboardSpace style={{ backgroundColor: colors.bg.primary }}>
      <ScrollView style={{ flex: 1, paddingTop: insets.top + 8 }} contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        <BackButton onPress={() => router.back()} />
        <View style={{ paddingHorizontal: 16, marginBottom: 16 }}>
          <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.xl, color: colors.text.primary }}>{t("Доставка", "Yetkazish")}: {order.orderNumber}</Text>
          <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.secondary, marginTop: 2 }}>
            {order.shopName ?? t("Магазин", "Do'kon")} • {t("Итого", "Jami")}: {formatMoney(total)}
          </Text>
          {staleAt !== null && <StaleNote at={staleAt} />}
        </View>

        <ItemsCard order={order} />
        <OutcomeCard value={result} onChange={setResult} />
        {takesMoney && (
          <PaymentCard
            result={result} prepaid={prepaid} owed={owed} debt={debt} paid={paidAmount} onPaid={setPaidAmount} way={way} onWay={setWay}
            asksDue={asksDue} due={due} onDue={setDue} dueHint={format(addDays(new Date(), 7), "dd.MM.yyyy")}
          />
        )}
        {takesGoods && <ReturnCard order={order} whole={result === "returned"} reason={reason} onReason={setReason} returned={returned} onType={typeReturned} onStep={stepReturned} />}

        <HandoverCard>
          <FieldLabel>{t("Комментарий:", "Izoh:")}</FieldLabel>
          <TextInput
            accessibilityLabel={t("Комментарий", "Izoh")} value={notes} onChangeText={setNotes} multiline maxLength={500}
            placeholder={t("Комментарий курьера...", "Kuryer izohi...")} placeholderTextColor={colors.text.muted}
            style={{ ...field, minHeight: 60, paddingTop: 10, fontFamily: Typography.fontRegular, fontSize: Typography.size.base, textAlignVertical: "top" }}
          />
        </HandoverCard>
      </ScrollView>

      {/* Строкой под списком, а не поверх него: над клавиатурой кнопка остаётся на виду. */}
      <View style={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border.default }}>
        <PressableScale
          onPress={submit} disabled={sending} haptic="medium"
          style={{ height: 52, borderRadius: Radii.lg, backgroundColor: takesGoods ? outcomeColor(colors, result) : colors.brand.primary, alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.brand.ink }}>
            {sending ? t("Отправка...", "Yuborilmoqda...") : t("ЗАВЕРШИТЬ ДОСТАВКУ", "YETKAZISHNI YAKUNLASH")}
          </Text>
        </PressableScale>
      </View>
    </KeyboardSpace>
  );
}

function BackButton({ onPress }: { onPress: () => void }) {
  const t = useT();
  const colors = useThemeColors();
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={t("Назад", "Orqaga")} style={{ width: 44, height: 44, marginLeft: 6, justifyContent: "center", alignItems: "center" }}>
      <Feather name="arrow-left" size={24} color={colors.text.primary} />
    </TouchableOpacity>
  );
}
