/** Сколько собрать, у скольких магазинов и сколько висит самый старый долг. */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useT } from "../../i18n";
import type { DebtTotals } from "../../lib/my-debts";
import { plural } from "../../lib/plural";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { usePlateText } from "../home/plate-text";
import { Plate } from "../home/Plate";
import { Money } from "../kit/Money";
import { useDebtAge } from "./debt-words";

export function DebtsHead({ totals: { remaining, inHand, shops, days } }: { totals: DebtTotals }) {
  const t = useT();
  const colors = useThemeColors();
  const { small } = usePlateText();
  const age = useDebtAge();
  if (remaining <= 0 && inHand <= 0) return null;
  return (
    <Plate>
      <Text style={small}>{t("Осталось собрать", "Yig'ish qoldi")}</Text>
      <Money value={remaining} size={33} color={colors.hero.ink} unitColor={colors.hero.inkSoft} />
      {remaining > 0 ? <Text style={small}>{t(`${shops} ${plural(shops, "магазин", "магазина", "магазинов")} · самому старому долгу ${age.words(days)}`, `${shops} ta do'kon · eng eski qarz ${age.words(days)}`)}</Text> : null}
      {inHand > 0 ? (
        // Чтобы второй раз не просили: деньги у человека, а в кассе их ещё нет.
        <View testID="debts-in-hand">
          <View style={{ height: 1, marginVertical: 11, backgroundColor: colors.hero.inkSoft, opacity: 0.22 }} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Feather name="clock" size={15} color={colors.hero.inkSoft} />
            <Text style={[small, { flex: 1 }]}>{t(`${formatMoney(inHand)} уже взято, ждёт кассы`, `${formatMoney(inHand)} olingan, kassani kutmoqda`)}</Text>
          </View>
        </View>
      ) : null}
    </Plate>
  );
}
