/** Шаг третий: проверить, договориться об оплате и сроке, подтвердить. */
import React, { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import type { Product } from "../../../api";
import type { NewOrder, PayWay } from "../../../hooks/useNewOrder";
import { useScrollBar } from "../../../hooks/useScrollBar";
import { RefusalNote } from "../../RefusalNote";
import { useT } from "../../../i18n";
import type { CartLine } from "../../../lib/cart";
import { ORDER_NOTES_MAX } from "../../../lib/order-edit";
import { paymentMethodLabel } from "../../../lib/order-status";
import { plural } from "../../../lib/plural";
import { lastTimeMap } from "../../../lib/repeat-order";
import { dots } from "../../../lib/text";
import { formatQty } from "../../../lib/units";
import { formatMoney } from "../../../store/branding";
import { useThemeColors } from "../../../store/theme";
import { Radii, Spacing, Typography } from "../../../theme";
import { PressableScale } from "../../Animated";
import { SumLine } from "../../director/SumLine";
import { AmountWindow } from "../../goods/AmountWindow";
import { BottomBar } from "../../kit/BottomBar";
import { EmptyNote } from "../../kit/EmptyNote";
import { Group, IconTile, Row, SectionHead } from "../../kit/Group";
import { InputField } from "../../kit/InputField";
import { MiniButton } from "../../kit/MiniButton";
import { ShopAvatar } from "../../kit/ShopAvatar";
import { OnBackdrop, useWell } from "../../kit/tone";
import { TopBar } from "../../kit/TopBar";
import { PromisedDelivery } from "../PromisedDelivery";
import { OrderLineCard } from "./OrderLineCard";
import { SellerField } from "./SellerField";
import { FitText } from "../../kit/FitText";

/** Товар строки: из каталога магазина, а пока его нет — из самой строки. */
const productOf = (l: CartLine, known?: Product): Product =>
  known ?? { id: l.productId, name: l.name, unitPrice: String(l.unitPrice), available: l.available === null ? null : String(l.available), unit: l.unit, tiers: l.tiers as Product["tiers"] };

export function CheckStep({ order }: { order: NewOrder }) {
  const { shop, lines, step, drop, put, hint, total, before, units, blocked, sending } = order;
  const { products } = order.catalog;
  const t = useT();
  const colors = useThemeColors();
  const { y, onScroll } = useScrollBar();
  const [typing, setTyping] = useState<{ id: number; discount: boolean } | null>(null);
  const onType = useCallback((id: number, discount: boolean) => setTyping({ id, discount }), []);

  const byId = useMemo(() => new Map(products?.map(p => [p.id, p])), [products]);
  const lastTime = useMemo(() => lastTimeMap(hint?.lastTime), [hint]);
  const usual = (id: number) => Number(lastTime.get(id)?.quantity) || undefined;
  const line = typing && lines.find(l => l.productId === typing.id);
  const debt = Number(shop?.debt ?? 0);
  const count = t(`${lines.length} ${plural(lines.length, "товар", "товара", "товаров")}`, `${lines.length} ta tovar`);
  const off = before - total;
  const share = before > 0 ? Math.round((off / before) * 1000) / 10 : 0;

  return (
    <>
      <TopBar title={order.fixing ? t("Исправить заказ", "Buyurtmani tuzatish") : t("Новый заказ", "Yangi buyurtma")} y={y} onBack={order.back} />
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xl, gap: Spacing.xl }}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
        <View style={{ gap: Spacing.md }}>
          <RefusalNote why={order.refusal} />
          {order.repeatOf ? (
            <Group testID="repeat-notice">
              <Row lead={<IconTile icon="rotate-ccw" tone="blue" />} title={t(`Повтор заказа #${order.repeatOf}`, `#${order.repeatOf} buyurtma takrori`)} subtitle={t("Цены и остаток сегодняшние", "Narx va qoldiq bugungi")}
                below={order.repeatSkipped.length > 0 ? <Text testID="repeat-skipped" style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.status.warningInk, marginTop: Spacing.xs }}>{t(`Не повторены — сняты с продажи: ${order.repeatSkipped.join(", ")}`, `Takrorlanmadi — sotuvdan olingan: ${order.repeatSkipped.join(", ")}`)}</Text> : undefined} />
            </Group>
          ) : null}
          {shop ? (
            <Group testID="order-for">
              <Row testID="order-shop-change" onPress={() => order.go("shop")} accessibilityLabel={t(`${shop.name}. Сменить магазин`, `${shop.name}. Do'konni o'zgartirish`)} title={shop.name} titleLines={2} subtitle={shop.address || dots(shop.district, shop.city) || shop.ownerName} note={debt > 0 ? { text: t(`Долг ${formatMoney(debt)}`, `Qarz ${formatMoney(debt)}`), color: colors.status.dangerInk, lines: 2 } : undefined}
                lead={<ShopAvatar id={shop.id} name={shop.name} photo={shop.photoUrl} />}
                side={<Text maxFontSizeMultiplier={1.1} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.accent.primary }}>{t("Сменить", "O'zgartirish")}</Text>} />
            </Group>
          ) : null}
        </View>

        <View>
          <SectionHead title={t("Товары", "Tovarlar")} count={lines.length ? String(lines.length) : undefined} action={lines.length ? t("Добавить", "Qo'shish") : undefined} onAction={() => order.go("goods")} />
          {lines.length > 0 ? (
            <Group>
              {lines.map(l => <OrderLineCard key={l.productId} line={l} photo={byId.get(l.productId)?.photoUrl} lastTime={usual(l.productId)} onStep={step} onType={onType} onDrop={drop} />)}
            </Group>
          ) : (
            <Group><EmptyNote compact icon="shopping-cart" title={t("В заказе пусто", "Buyurtma bo'sh")} action={t("Выбрать товары", "Tovar tanlash")} onAction={() => order.go("goods")} /></Group>
          )}
        </View>

        <View>
          <SectionHead title={t("Оплата", "To'lov")} />
          <OnBackdrop value><PayWays value={order.payWay} onChange={order.setPayWay} /></OnBackdrop>
        </View>

        <SellerField value={order.seller} onChange={order.setSeller} shopAgentId={order.shopAgentId} />

        <PromisedDelivery value={order.promisedAt} onChange={order.setPromisedAt} />

        <InputField label={t("Примечание", "Izoh")} value={order.notes} onChange={order.setNotes} lines={3} maxLength={ORDER_NOTES_MAX} placeholder={t("Комментарий к заказу…", "Buyurtmaga izoh…")} testID="order-notes" />

        {off > 0.004 ? (
          <Group>
            <View style={{ paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm }}>
              <SumLine label={t("Без скидки", "Chegirmasiz")} value={formatMoney(before)} />
              <SumLine label={t(`Скидка ${formatQty(share)} %`, `Chegirma ${formatQty(share)} %`)} value={`−${formatMoney(off)}`} color={colors.status.successInk} />
              <SumLine total label={t("К оплате", "To'lanadi")} value={formatMoney(total)} />
            </View>
          </Group>
        ) : null}
      </Animated.ScrollView>

      <BottomBar above={<>
        {lines.length > 0 ? (
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: Spacing.md }}>
            <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, color: colors.text.secondary }}>{dots(count, units > 0 && t(`${formatQty(units)} ед.`, `${formatQty(units)} birlik`))}</Text>
            <FitText side="right" box={{ flex: 1 }} testID="order-total" style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xl, lineHeight: 27, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{formatMoney(total)}</FitText>
          </View>
        ) : null}
        {blocked ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
            <Feather name="alert-circle" size={16} color={colors.status.warningInk} />
            <Text testID="order-blocked" accessibilityLiveRegion="polite" style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.primary }}>{blocked}</Text>
            {order.short ? <MiniButton testID="take-what-is" label={t("Взять сколько есть", "Borini olish")} onPress={order.takeWhatIs} style={{ maxWidth: "56%" }} /> : null}
          </View>
        ) : null}
      </>}>
        <MiniButton testID="order-submit" tone="solid" grow height={52} busy={sending} disabled={blocked !== null} style={blocked ? { opacity: 0.45 } : undefined} label={t("Подтвердить заказ", "Buyurtmani tasdiqlash")} onPress={() => { void order.submit(); }} />
      </BottomBar>

      <AmountWindow
        product={line ? productOf(line, byId.get(line.productId)) : null} value={Number(line?.quantity) || 0} discount={line?.discount ?? "0"} toDiscount={typing?.discount}
        lastTime={line ? usual(line.productId) : undefined} onSave={put} onClose={() => setTyping(null)}
      />
    </>
  );
}

/** Чем платят — двумя рядами: четыре в ряд с крупным шрифтом телефона не умещались. */
function PayWays({ value, onChange }: { value: PayWay; onChange: (way: PayWay) => void }) {
  const t = useT();
  const colors = useThemeColors();
  const well = useWell();
  const ways: { key: PayWay; label: string; icon: keyof typeof Feather.glyphMap }[] = [
    { key: "cash", label: paymentMethodLabel("cash"), icon: "dollar-sign" },
    { key: "card", label: paymentMethodLabel("card"), icon: "credit-card" },
    { key: "transfer", label: paymentMethodLabel("transfer"), icon: "send" },
    { key: "debt", label: t("В долг", "Qarzga"), icon: "clock" },
  ];
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t("Оплата", "To'lov")} style={{ flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm }}>
      {ways.map(w => {
        const on = w.key === value;
        const ink = on ? colors.accent.primary : colors.text.primary;
        return (
          <PressableScale key={w.key} testID={`pay-${w.key}`} onPress={() => onChange(w.key)} haptic={on ? "none" : "selection"} accessibilityRole="radio" accessibilityState={{ checked: on }}
            style={{ flexGrow: 1, flexBasis: "46%", minHeight: 52, flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingHorizontal: Spacing.md, borderRadius: Radii.lg, borderCurve: "continuous", backgroundColor: on ? colors.brand.primaryDim : well }}>
            {/* Галочка встаёт на место значка: рядом с ней «Наличные» крупным шрифтом телефона не умещались. */}
            <Feather name={on ? "check" : w.icon} size={18} color={on ? ink : colors.text.secondary} />
            <FitText box={{ flex: 1 }} maxFontSizeMultiplier={1.3} style={{ fontFamily: on ? Typography.fontBold : Typography.fontMedium, fontSize: Typography.size.base, color: ink }}>{w.label}</FitText>
          </PressableScale>
        );
      })}
    </View>
  );
}
