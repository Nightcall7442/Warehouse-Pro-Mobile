/** Долг магазина по своим заказам — на его карточке, и приём денег тут же. */
import React, { useState } from "react";
import { View } from "react-native";
import { useMyDebts } from "../../hooks/useMyDebts";
import { useT } from "../../i18n";
import type { ShopDebt } from "../../lib/my-debts";
import { plural } from "../../lib/plural";
import { dots } from "../../lib/text";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { Group, IconTile, Row } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { CollectWindow } from "./CollectWindow";
import { useDebtAge } from "./debt-words";

export function ShopCollect({ shopId }: { shopId: number }) {
  const t = useT();
  const colors = useThemeColors();
  const age = useDebtAge();
  const { shops } = useMyDebts();
  const [job, setJob] = useState<{ key: number; shop: ShopDebt } | null>(null);
  const [open, setOpen] = useState(false);
  const mine = shops?.find(s => s.shopId === shopId);
  const unpaid = mine?.orders.filter(o => o.remaining > 0).length ?? 0;
  const inHand = mine?.inHand ?? 0;

  return (
    <>
      {mine ? (
        <View style={{ marginBottom: Spacing.lg }}>
          <Group testID="shop-collect">
            <Row
              lead={<IconTile icon="dollar-sign" tone="amber" />} kicker={t("По вашим заказам", "Buyurtmalaringiz bo'yicha")} title={formatMoney(mine.remaining)}
              subtitle={unpaid > 0 ? dots(t(`${unpaid} ${plural(unpaid, "заказ", "заказа", "заказов")}`, `${unpaid} ta buyurtma`), age.words(mine.days)) : null}
              note={inHand > 0 ? { text: t(`${formatMoney(inHand)} уже взято, ждёт кассы`, `${formatMoney(inHand)} olingan, kassani kutmoqda`), color: colors.status.warningInk, lines: 2, wide: true } : undefined}
              {...(unpaid > 0 ? { actionWidth: 104, action: <MiniButton height={44} style={{ width: 104 }} label={t("Принять", "Qabul qilish")} testID="shop-collect-open" accessibilityLabel={t("Принять оплату", "To'lovni qabul qilish")}
                onPress={() => { setJob(was => ({ key: (was?.key ?? 0) + 1, shop: mine })); setOpen(true); }} /> } : null)}
            />
          </Group>
        </View>
      ) : null}
      {job ? <CollectWindow key={job.key} visible={open} shop={job.shop} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
