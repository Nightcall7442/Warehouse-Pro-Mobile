/**
 * Сколько взять — числом, а в самом заказе ещё и скидка на строку.
 *
 * В каталоге количество менялось только плюсом: сорок ящиков — сорок нажатий,
 * поэтому большие заказы набирали на следующем экране, вспоминая, что просили.
 */
import React, { useState } from "react";
import { Text, View } from "react-native";
import type { Product } from "../../api";
import { useT } from "../../i18n";
import { clampDiscountText } from "../../lib/discount";
import { qty } from "../../lib/format";
import { lineTotal } from "../../lib/order-money";
import { isBaseTier } from "../../lib/price-tiers";
import { dots } from "../../lib/text";
import { formatQty } from "../../lib/units";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { InputField } from "../kit/InputField";
import { MiniButton } from "../kit/MiniButton";
import { ProductPic } from "../kit/ProductPic";
import { Sheet } from "../kit/Sheet";
import { useGoodWords } from "./good-words";
import { inPhrase, usePlaceWords } from "./goods-place";

interface Props {
  /** Чей набор открыт; null — окно закрыто. */
  product: Product | null;
  value: number;
  lastTime?: number;
  /** Скидка строки, %. Не передана — здесь её не ставят (каталог, сканер). */
  discount?: string;
  /** Открыли ради скидки — курсор в ней, а не в количестве. */
  toDiscount?: boolean;
  /** 0 — убрать из заказа. */
  onSave: (product: Product, amount: number, discount?: string) => void;
  onClose: () => void;
}

export function AmountWindow({ product, ...rest }: Props) {
  // Окно ещё уезжает, а товара уже нет: показывается прежний. Каждое открытие — с чистого поля.
  const [open, setOpen] = useState({ product, last: product, turn: 0 });
  if (product !== open.last) setOpen({ product: product ?? open.product, last: product, turn: open.turn + (product ? 1 : 0) });
  return open.product ? <Amount key={open.turn} {...rest} product={open.product} visible={product !== null} /> : null;
}

function Amount({ product, value, lastTime, discount, toDiscount, visible, onSave, onClose }: Omit<Props, "product"> & { product: Product; visible: boolean }) {
  const colors = useThemeColors();
  const t = useT();
  const [text, setText] = useState(value > 0 ? qty(value) : "");
  const [off, setOff] = useState(Number(discount) > 0 ? discount! : "");
  const amount = Number(text.replace(",", ".")) || 0;
  const w = useGoodWords(product, amount);
  const place = usePlaceWords();
  const over = w.stock !== null && amount > w.stock;
  const pack = Number(product.packSize) || 0;
  const drop = amount <= 0 && value > 0;
  const steps = (product.tiers ?? []).filter(s => !isBaseTier(s.minQuantity)).sort((a, b) => Number(a.minQuantity) - Number(b.minQuantity));
  const total = formatMoney(lineTotal({ unitPrice: Number(product.unitPrice), tiers: product.tiers, quantity: String(amount), discount: off || "0" }));

  // Цену от количества для продажи с машины считает сервер: своя сумма здесь разошлась бы с итогом.
  const sum = place.van ? "" : ` · ${total}`;
  const save = () => { onSave(product, amount, discount === undefined ? undefined : off || "0"); onClose(); };
  return (
    <Sheet
      visible={visible} typing onClose={onClose} title={product.name} testID="amount-window"
      footer={
        <View style={{ flexDirection: "row" }}>
          <MiniButton testID="amount-save" tone={drop ? "danger" : "solid"} grow height={52} disabled={over || (amount <= 0 && !drop)} onPress={save}
            label={drop ? place.drop : amount <= 0 ? place.add : value > 0 ? t(`Готово${sum}`, `Tayyor${sum}`) : `${place.add}${sum}`} />
        </View>
      }
    >
      <View style={{ gap: Spacing.base }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
          <ProductPic photo={product.photoUrl} size={64} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, lineHeight: 24, color: colors.text.primary }}>{t(`${formatMoney(w.price)} за ${w.unit}`, `${w.unit} — ${formatMoney(w.price)}`)}</Text>
            {steps.length ? (
              <Text testID="amount-steps" style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>
                {dots(...steps.map(s => t(`от ${formatQty(s.minQuantity)} — ${formatMoney(s.price)}`, `${formatQty(s.minQuantity)} dan — ${formatMoney(s.price)}`)))}
              </Text>
            ) : null}
            {w.until ? <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.status.warningInk }}>{dots(`${w.state} ${w.until}`, w.was && t(`было ${w.was}`, `edi ${w.was}`))}</Text> : null}
          </View>
        </View>
        <InputField
          testID="amount-input" label={t("Сколько", "Nechta")} value={text} unit={w.unit} keyboardType="decimal-pad" placeholder="0" autoFocus={!toDiscount} selectTextOnFocus
          onChange={next => { if (/^\d{0,6}([.,]\d{0,3})?$/.test(next)) setText(next); }}
          error={over ? place.only(w.left) : null}
          hint={dots(w.stock === null ? w.left : inPhrase(place.left(w.left)), lastTime && t(`в прошлый раз ${formatQty(lastTime)} ${w.unit}`, `o'tgan safar ${formatQty(lastTime)} ${w.unit}`))}
        />
        {discount !== undefined ? (
          <InputField testID="amount-discount" label={t("Скидка", "Chegirma")} value={off} unit="%" keyboardType="decimal-pad" placeholder="0" autoFocus={toDiscount} selectTextOnFocus onChange={next => setOff(clampDiscountText(next))} />
        ) : null}
        {pack > 1 ? (
          <View style={{ flexDirection: "row" }}>
            <MiniButton testID="amount-pack" tone="quiet" icon="plus" height={44} onPress={() => setText(qty(amount + pack))}
              label={t(`${product.packLabel || "упаковка"} · ${formatQty(pack)} ${w.unit}`, `${product.packLabel || "qadoq"} · ${formatQty(pack)} ${w.unit}`)} />
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}
