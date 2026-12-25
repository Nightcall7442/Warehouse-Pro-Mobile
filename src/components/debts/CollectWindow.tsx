/**
 * «Принять оплату»: магазин отдал деньги за долг.
 *
 * Сумма одна, а заказов бывает несколько: сначала закрываются старые, и под
 * каждым видно, сколько на него пришлось. Записывается каждая часть своим
 * платежом — в офисе деньги принимают по заказам.
 */
import React, { useMemo, useState } from "react";
import { Text, View } from "react-native";
import type { PayWay } from "../../api";
import { useDebtPayment } from "../../hooks/useDebtPayment";
import { useLang, useT } from "../../i18n";
import { ask } from "../../lib/ask";
import { dayMonth, moment } from "../../lib/dates";
import { spreadPayment, type ShopDebt } from "../../lib/my-debts";
import { parseSum } from "../../lib/order-money";
import { paymentMethodLabel } from "../../lib/order-status";
import { dots } from "../../lib/text";
import { formatMoney, useCurrencySymbol } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { CheckMark } from "../kit/CheckMark";
import { Group, Row } from "../kit/Group";
import { InputField } from "../kit/InputField";
import { MiniButton } from "../kit/MiniButton";
import { Segmented } from "../kit/Segmented";
import { Sheet } from "../kit/Sheet";
import { useDebtAge } from "./debt-words";

const WAYS: readonly PayWay[] = ["cash", "card", "transfer"];

const shown = (n: number): string => (n > 0 ? n.toLocaleString("ru").replace(/\s/g, " ") : "");

export function CollectWindow({ visible, shop, onClose }: { visible: boolean; /** Каким магазин был, когда окно открыли. */ shop: ShopDebt; onClose: () => void }) {
  const t = useT();
  const lang = useLang();
  const unit = useCurrencySymbol();
  const colors = useThemeColors();
  const age = useDebtAge();
  const { paying, pay } = useDebtPayment();
  const unpaid = useMemo(() => shop.orders.filter(o => o.remaining > 0), [shop]);
  const [off, setOff] = useState<readonly number[]>([]);
  /** Набранное руками; пока не трогали — весь остаток отмеченных заказов. */
  const [typed, setTyped] = useState<string | null>(null);
  const [way, setWay] = useState<PayWay>("cash");

  const chosen = unpaid.filter(o => !off.includes(o.orderId));
  const due = Math.round(chosen.reduce((acc, o) => acc + o.remaining, 0) * 100) / 100;
  const text = typed ?? shown(due);
  const sum = parseSum(text);
  const wrong = Number.isNaN(sum) ? t("Напишите сумму цифрами", "Summani raqam bilan yozing")
    : sum !== null && sum > due ? t(`Больше остатка: ${formatMoney(due)}`, `Qoldiqdan ko'p: ${formatMoney(due)}`) : null;
  const parts = wrong || !sum ? null : spreadPayment(chosen, sum);
  const partial = parts !== null && sum !== null && sum < due;
  const dirty = typed !== null || off.length > 0 || way !== "cash";

  const submit = async () => {
    if (!parts) return;
    const done = await pay(chosen.filter(o => (parts.get(o.orderId) ?? 0) > 0).map(o => ({
      shop: { id: shop.shopId, name: shop.name }, order: { id: o.orderId, number: o.orderNumber }, amount: parts.get(o.orderId) ?? 0, method: way,
    })));
    if (done) onClose();
  };
  const close = () => {
    if (paying) return;
    if (!dirty) { onClose(); return; }
    ask(t("Закрыть без записи?", "Yozmasdan yopasizmi?"), t("Оплата не будет записана.", "To'lov yozilmaydi."), [
      { text: t("Остаться", "Qolish"), style: "cancel" },
      { text: t("Закрыть", "Yopish"), style: "destructive", onPress: onClose },
    ]);
  };
  const toggle = (id: number) => setOff(was => (was.includes(id) ? was.filter(x => x !== id) : [...was, id]));

  return (
    <Sheet
      testID="collect-window" visible={visible} onClose={close} locked={dirty || paying} title={t("Принять оплату", "To'lovni qabul qilish")} subtitle={shop.name}
      footer={<MiniButton height={50} tone="solid" icon="check" testID="collect-save" disabled={!parts} busy={paying} onPress={() => { void submit(); }}
        label={parts && sum ? t(`Принять ${formatMoney(sum)}`, `${formatMoney(sum)} qabul qilish`) : t("Принять", "Qabul qilish")} />}
    >
      <View style={{ gap: Spacing.lg }}>
        <Group>
          {unpaid.map(o => {
            const on = !off.includes(o.orderId), part = parts?.get(o.orderId) ?? 0, date = moment(o.createdAt);
            return (
              <Row key={o.orderId} testID={`collect-order-${o.orderId}`} title={o.orderNumber} subtitle={dots(date && dayMonth(date, lang), age.words(o.days))} value={formatMoney(o.remaining)}
                // Один заказ отмечать не из чего.
                {...(unpaid.length > 1 ? { lead: <CheckMark on={on} box={28} />, checked: on, onPress: () => toggle(o.orderId) } : null)}
                note={partial && on && unpaid.length > 1 ? {
                  text: part <= 0 ? t("на этот не хватило", "bunga yetmadi") : part < o.remaining ? t(`зачтём ${formatMoney(part)}`, `${formatMoney(part)} hisoblanadi`) : t("закроется целиком", "to'liq yopiladi"),
                  color: part > 0 ? colors.status.successInk : colors.text.tertiary,
                } : undefined} />
            );
          })}
        </Group>
        <InputField testID="collect-sum" label={t("Сколько отдали", "Qancha berishdi")} unit={unit} value={text} onChange={setTyped} keyboardType="decimal-pad" placeholder="0" maxLength={18} selectTextOnFocus
          error={wrong} hint={partial && sum !== null ? t(`Останется ${formatMoney(due - sum)}`, `${formatMoney(due - sum)} qoladi`) : t("Весь остаток", "Butun qoldiq")} />
        <Segmented<PayWay> label={t("Чем заплатили", "Qanday to'lashdi")} value={way} onChange={setWay} testID="collect-way" items={WAYS.map(key => ({ key, label: paymentMethodLabel(key) }))} />
        <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 19, color: colors.text.secondary }}>
          {way === "cash"
            ? t("Наличные запишутся на вас. Долг магазина закроется, когда их примет касса.", "Naqd pul sizning nomingizga yoziladi. Do'kon qarzi kassa qabul qilganda yopiladi.")
            : t("Оплата записывается на ваше имя, офис получает уведомление.", "To'lov sizning nomingizga yoziladi, ofis xabar oladi.")}
        </Text>
      </View>
    </Sheet>
  );
}
