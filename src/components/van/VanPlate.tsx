/** Сколько сдать вечером — главное число водителя; рядом, сколько прошло мимо кассы. */
import React from "react";
import { Text, View } from "react-native";
import type { VanDay } from "../../api";
import { useT } from "../../i18n";
import { plural } from "../../lib/plural";
import { formatAmount, formatMoney } from "../../store/branding";
import { Plate, PlateWell } from "../home/Plate";
import { usePlateText } from "../home/plate-text";
import { Money } from "../kit/Money";
import { useThemeColors } from "../../store/theme";

export function VanPlate({ totals, unsentCash }: {
  totals: VanDay["totals"];
  /** Наличные по продажам, которых сервер ещё не видел: в «сдать» их нет, а на руках они есть. */
  unsentCash: number;
}) {
  const t = useT();
  const colors = useThemeColors();
  const { small } = usePlateText();
  const { count, total, cash, nonCash, credit } = totals;
  return (
    <Plate wells={nonCash > 0 || credit > 0 ? <>
      <PlateWell testID="van-noncash" label={t("Безналом", "Naqdsiz")} value={formatAmount(nonCash)} />
      <PlateWell testID="van-credit" label={t("В долг", "Qarzga")} value={formatAmount(credit)} />
    </> : undefined}>
      <Text style={small}>{t("Сдать наличными", "Naqd topshirish")}</Text>
      <View testID="van-cash"><Money value={cash} size={33} color={colors.hero.ink} unitColor={colors.hero.inkSoft} /></View>
      {unsentCash > 0 ? <Text testID="van-unsent-cash" style={[small, { color: colors.hero.ink }]}>{t(`и ещё ${formatMoney(unsentCash)} — продажи ждут отправки`, `va yana ${formatMoney(unsentCash)} — sotuvlar yuborishni kutmoqda`)}</Text> : null}
      <Text testID="van-sold" style={small}>
        {count === 0 ? t("Продаж ещё не было", "Hali sotuv bo'lmagan") : t(`Продано на ${formatMoney(total)} · ${count} ${plural(count, "продажа", "продажи", "продаж")}`, `${formatMoney(total)}lik sotildi · ${count} ta sotuv`)}
      </Text>
    </Plate>
  );
}
