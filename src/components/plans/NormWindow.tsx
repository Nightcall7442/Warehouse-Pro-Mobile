/**
 * Норма сотрудника на месяц.
 *
 * Прежнее окно не показывало действующую норму, «5.000.000» читало пятью, а
 * нормы по заказам в нём не было — поставленную на сайте телефон не видел.
 * Мерчандайзер заказов не берёт: у него только визиты.
 */
import React, { useState } from "react";
import { View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createSalesTarget, type NormRow, type Visitor } from "../../api";
import { useLang, useT } from "../../i18n";
import { ask } from "../../lib/ask";
import { dayMonth, monthName } from "../../lib/dates";
import { errorText } from "../../lib/error-text";
import { money } from "../../lib/monthly-plan";
import { parseSum } from "../../lib/order-money";
import { plural } from "../../lib/plural";
import { NORM_FIGURES } from "../../lib/stale-keys";
import { dayDate } from "../../lib/team-plans";
import { dots } from "../../lib/text";
import { useCurrencySymbol } from "../../store/branding";
import { notify } from "../../store/toast";
import { Spacing } from "../../theme";
import { InputField } from "../kit/InputField";
import { Group, IconTile, Row } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { Sheet } from "../kit/Sheet";

const shown = (n: string | number | null | undefined): string => (Number(n) > 0 ? Number(n).toLocaleString("ru").replace(/\s/g, " ") : "");

export function NormWindow({ visible, person, norm, from, to, onClose }: {
  visible: boolean; person: Visitor; norm?: NormRow;
  /** Первое и последнее число месяца. */
  from: string; to: string;
  onClose: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const qc = useQueryClient();
  const unit = useCurrencySymbol();
  const visitsOnly = person.role === "merchandiser";
  const was = { sum: shown(norm?.targetAmount), orders: shown(norm?.orderCountTarget), visits: shown(norm?.visitTarget) };
  const [sum, setSum] = useState(was.sum);
  const [orders, setOrders] = useState(was.orders);
  const [visits, setVisits] = useState(was.visits);

  const amount = parseSum(sum), orderCount = parseSum(orders), visitPct = parseSum(visits);
  const wrong = {
    sum: Number.isNaN(amount) ? t("Напишите сумму цифрами", "Summani raqam bilan yozing") : null,
    orders: orderCount !== null && !Number.isInteger(orderCount) ? t("Целое число заказов", "Buyurtmalar soni butun bo'lsin") : null,
    visits: visitPct !== null && !(visitPct >= 0 && visitPct <= 100) ? t("От 0 до 100 %", "0 dan 100 % gacha") : null,
  };
  const dirty = sum !== was.sum || orders !== was.orders || visits !== was.visits;
  const empty = !amount && !orderCount && !visitPct;
  const ok = !wrong.sum && !wrong.orders && !wrong.visits;
  const month = monthName(dayDate(from), lang);

  const save = useMutation({
    // Целиком, а не только изменённое: норма, что тянется с прошлого месяца, в
    // этом заводится заново, и неназванное в неё не попало бы. Чего прежний
    // сервер не сказал (undefined) — не трогаем.
    mutationFn: (off: boolean) => createSalesTarget({
      userId: person.id, periodType: "monthly", periodStart: from, periodEnd: to,
      targetAmount: off ? 0 : amount ?? 0,
      orderCountTarget: off ? null : orders === was.orders && norm && norm.orderCountTarget === undefined ? undefined : orderCount || null,
      visitTarget: off ? null : visits === was.visits && norm && norm.visitTarget === undefined ? undefined : visitPct || null,
    }),
    onSuccess: (_, off) => {
      notify.success(off || empty ? t("Норма снята", "Norma olib tashlandi") : norm ? t("Норма изменена", "Norma o'zgartirildi") : t("Норма поставлена", "Norma qo'yildi"));
      onClose();
    },
    onError: e => notify.error(errorText(e)),
    onSettled: () => { for (const queryKey of NORM_FIGURES) void qc.invalidateQueries({ queryKey }); },
  });
  const askOff = () => ask(t("Снять норму?", "Norma olib tashlansinmi?"), t(`${person.name}: с месяца «${month}» нормы не будет.`, `${person.name}: ${month} oyidan norma bo'lmaydi.`), [
    { text: t("Отмена", "Bekor"), style: "cancel" },
    { text: t("Снять", "Olib tashlash"), style: "destructive", onPress: () => save.mutate(true) },
  ]);
  const close = () => {
    if (save.isPending) return;
    if (!dirty) { onClose(); return; }
    ask(t("Закрыть без сохранения?", "Saqlamasdan yopasizmi?"), t("Новая норма не сохранится.", "Yangi norma saqlanmaydi."), [
      { text: t("Остаться", "Qolish"), style: "cancel" },
      { text: t("Закрыть", "Yopish"), style: "destructive", onPress: onClose },
    ]);
  };

  const made = Number(norm?.actualAmount ?? 0), madeOrders = norm?.actualOrderCount ?? 0, madeVisits = Math.round(Number(norm?.actualVisitPct ?? 0));
  const carried = norm?.since && norm.since < from ? dayMonth(dayDate(norm.since), lang) : null;
  return (
    <Sheet
      testID="norm-window" visible={visible} onClose={close} locked={dirty || save.isPending} title={person.name} subtitle={t(`Норма на ${month}`, `${month} oyi uchun norma`)}
      footer={
        <View style={{ flexDirection: "row", gap: Spacing.sm }}>
          <MiniButton grow height={50} tone="solid" icon="check" testID="norm-save" label={t("Сохранить", "Saqlash")} disabled={!dirty || !ok || (empty && !norm)} busy={save.isPending} onPress={() => save.mutate(false)} />
          {norm ? <MiniButton height={50} tone="danger" icon="trash-2" testID="norm-off" accessibilityLabel={t("Снять норму", "Normani olib tashlash")} disabled={save.isPending} onPress={askOff} style={{ width: 54 }} /> : null}
        </View>
      }
    >
      <View style={{ gap: Spacing.lg }}>
        {carried ? <Group><Row lead={<IconTile icon="info" tone="blue" size={34} />} title={t(`Действует с ${carried}`, `${carried}dan amal qiladi`)} subtitle={t("Новую на этот месяц не ставили", "Bu oyga yangisi qo'yilmagan")} /></Group> : null}
        {visitsOnly ? null : (
          <>
            <InputField testID="norm-sum" label={t("Сумма продаж", "Sotuv summasi")} unit={unit} value={sum} onChange={setSum} keyboardType="decimal-pad" placeholder="150 000 000" maxLength={18}
              error={wrong.sum} hint={dots(amount ? money(amount) : null, made > 0 && t(`продано ${money(made)}`, `sotildi ${money(made)}`))} />
            <InputField testID="norm-orders" label={t("Заказов за месяц", "Oyiga buyurtma")} value={orders} onChange={setOrders} keyboardType="number-pad" placeholder="120" maxLength={6}
              error={wrong.orders} hint={madeOrders > 0 ? t(`сделано ${madeOrders} ${plural(madeOrders, "заказ", "заказа", "заказов")}`, `${madeOrders} ta buyurtma olindi`) : null} />
          </>
        )}
        <InputField testID="norm-visits" label={t("Выполнить визитов из плана", "Rejadagi tashriflardan")} unit="%" value={visits} onChange={setVisits} keyboardType="number-pad" placeholder="90" maxLength={3}
          error={wrong.visits} hint={madeVisits > 0 ? t(`выполнено ${madeVisits} %`, `${madeVisits} % bajarildi`) : null} />
      </View>
    </Sheet>
  );
}
