/** Строки машины: что лежит в кузове и кому уже продали. */
import React from "react";
import type { VanDayLine, VanDaySale } from "../../api";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { whenAt } from "../../lib/dates";
import { paymentMethodLabel } from "../../lib/order-status";
import { dots } from "../../lib/text";
import { formatQty, unitShort } from "../../lib/units";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { GroupedCell, IconTile, Row } from "../kit/Group";
import { ProductPic } from "../kit/ProductPic";
import type { Tone } from "../kit/tone";

export const VanGoodRow = React.memo(function VanGoodRow({ line, first, last }: { line: VanDayLine; first: boolean; last: boolean }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const expired = Math.round((line.onHand - line.sellable) * 1000) / 1000;
  return (
    <GroupedCell first={first} last={last}>
      <Row testID={`van-good-${line.productId}`} lead={<ProductPic photo={line.photoUrl} size={48} />} title={line.name} titleLines={3}
        subtitle={t(`продано ${formatQty(line.sold)} из ${formatQty(line.loaded)}`, `${formatQty(line.loaded)} dan ${formatQty(line.sold)} sotildi`)}
        note={expired > 0 ? { text: t(`Просрочено, не продавать: ${formatQty(expired)}`, `Muddati o'tgan, sotmang: ${formatQty(expired)}`), color: colors.status.dangerInk, lines: 2 } : undefined}
        value={`${formatQty(line.onHand)} ${unitShort(line.unit ?? undefined, lang)}`} />
    </GroupedCell>
  );
});

const LOOK: Record<string, { icon: React.ComponentProps<typeof IconTile>["icon"]; tone: Tone }> = {
  cash: { icon: "dollar-sign", tone: "green" },
  card: { icon: "credit-card", tone: "blue" },
  transfer: { icon: "send", tone: "purple" },
  debt: { icon: "clock", tone: "amber" },
};

export const VanSaleRow = React.memo(function VanSaleRow({ sale, first, last, onOpen }: { sale: VanDaySale; first: boolean; last: boolean; onOpen: (id: number) => void }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const today = useToday();
  const way = sale.paymentMethod ?? "";
  const look = LOOK[way] ?? { icon: "shopping-bag", tone: "teal" };
  return (
    <GroupedCell first={first} last={last}>
      <Row testID={`van-sale-${sale.id}`} lead={<IconTile icon={look.icon} tone={look.tone} />} title={sale.shopName} titleLines={2}
        subtitle={dots(sale.orderNumber, sale.deliveredAt && whenAt(sale.deliveredAt, lang, today), way && paymentMethodLabel(way))}
        // Закрытая продажа в «сдать» не входит — иначе водитель искал бы, куда делась её сумма.
        note={sale.closed ? { text: t("Деньги приняты", "Pul qabul qilindi"), color: colors.status.successInk }
          : sale.credit > 0 && way !== "debt" ? { text: t(`В долг ${formatMoney(sale.credit)}`, `Qarzga ${formatMoney(sale.credit)}`), color: colors.status.warningInk } : undefined}
        value={formatMoney(sale.total)} onPress={() => onOpen(sale.id)} />
    </GroupedCell>
  );
});
