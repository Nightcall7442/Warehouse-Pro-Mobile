/**
 * Правка заказа — страницей поверх карточки, товары добавляются страницей поверх неё.
 *
 * Было окно с двумя вкладками, «Сохранить» — на каждой своё, а добавить товар
 * можно было лишь из короткого списка. Теперь одна страница и одна кнопка: что
 * было, что станет и на сколько.
 */
import React, { useState } from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import type { OrderDetail } from "../../../api";
import { useHardwareBack } from "../../../hooks/useHardwareBack";
import { useOrderEdit } from "../../../hooks/useOrderEdit";
import { useScrollBar } from "../../../hooks/useScrollBar";
import { useT } from "../../../i18n";
import { clampDiscountText } from "../../../lib/discount";
import { ORDER_NOTES_MAX, type EditLine } from "../../../lib/order-edit";
import { formatMoney } from "../../../store/branding";
import { useThemeColors } from "../../../store/theme";
import { Spacing, Typography } from "../../../theme";
import { KeyboardSpace } from "../../KeyboardSpace";
import { AmountWindow } from "../../goods/AmountWindow";
import { BottomBar } from "../../kit/BottomBar";
import { Group, SectionHead } from "../../kit/Group";
import { InputField } from "../../kit/InputField";
import { MiniButton } from "../../kit/MiniButton";
import { StepLayer } from "../../kit/StepLayer";
import { TopBar } from "../../kit/TopBar";
import { GoodsPicker } from "../GoodsPicker";
import { EditLineCard } from "./EditLineCard";
import { FitText } from "../../kit/FitText";

export function OrderEdit({ order, office, refresh, onClose }: {
  order: OrderDetail;
  /** Скидку и примечание правит офис, состав — все, пока заказ не ушёл к курьеру. */
  office: boolean;
  refresh: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const { y, onScroll } = useScrollBar();
  const edit = useOrderEdit(order, { onDone: onClose, refresh });
  const { lines, kept, productOf, put, bump, drop, blocked, total } = edit;
  const [step, setStep] = useState<"lines" | "goods" | "back">("lines");
  const picking = step === "goods";
  const [typing, setTyping] = useState<EditLine | null>(null);
  useHardwareBack(picking, () => setStep("back"));
  const title = t("Изменить заказ", "Buyurtmani o'zgartirish");

  return (
    <>
      <StepLayer testID="order-edit" top={!picking} dir={step === "back" ? -1 : 0}>
        <KeyboardSpace>
          <TopBar title={title} subtitle={order.shop?.name ?? order.shopName} y={y} onBack={edit.cancel} />
          {/* Пока сохраняется, строки не трогаются: поправленное в эту секунду закрылось бы вместе со страницей. */}
          <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} pointerEvents={edit.saving ? "none" : "auto"} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: Spacing.xxl, gap: Spacing.lg }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <View>
              <SectionHead title={t("Товары", "Tovarlar")} count={String(kept.length)} />
              <View style={{ flexDirection: "row", marginBottom: Spacing.sm }}>
                <MiniButton testID="order-add-goods" grow height={48} icon="plus" label={t("Добавить товар", "Mahsulot qo'shish")} onPress={() => setStep("goods")} />
              </View>
              <Group>
                {lines.map(l => (
                  <EditLineCard key={l.product.id} line={l} product={productOf(l)} onStep={d => bump(productOf(l), d)} onType={() => setTyping(l)} onDrop={() => drop(l)} onReturn={() => put(l.product, l.was)} />
                ))}
              </Group>
            </View>
            {office ? <>
              <InputField testID="order-edit-discount" label={t("Скидка на весь заказ", "Butun buyurtmaga chegirma")} unit="%" value={edit.percent.replace(".", ",")} onChange={v => edit.setPercent(clampDiscountText(v))} keyboardType="decimal-pad" placeholder="0" selectTextOnFocus />
              <InputField testID="order-edit-note" label={t("Примечание", "Izoh")} value={edit.notes} onChange={edit.setNotes} lines={3} maxLength={ORDER_NOTES_MAX} placeholder={t("Комментарий к заказу…", "Buyurtmaga izoh…")} />
            </> : null}
          </Animated.ScrollView>
          <BottomBar above={<>
            {edit.changed ? (
              <View testID="order-edit-total" style={{ flexDirection: "row", alignItems: "baseline", gap: Spacing.md }}>
                <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, color: colors.text.secondary, fontVariant: ["tabular-nums"] }}>{t(`Было ${formatMoney(order.total)}`, `Edi ${formatMoney(order.total)}`)}</Text>
                <FitText side="right" box={{ flex: 1 }} style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xl, lineHeight: 27, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{formatMoney(total)}</FitText>
              </View>
            ) : null}
            {blocked ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
                <Feather name="alert-circle" size={16} color={colors.status.warningInk} />
                <Text accessibilityLiveRegion="polite" style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.primary }}>{blocked}</Text>
              </View>
            ) : null}
          </>}>
            <MiniButton testID="order-edit-save" tone="solid" grow height={52} busy={edit.saving} disabled={blocked !== null || !edit.dirty} style={blocked || !edit.dirty ? { opacity: 0.45 } : undefined} label={t("Сохранить", "Saqlash")} onPress={edit.submit} />
          </BottomBar>
        </KeyboardSpace>
      </StepLayer>
      {picking ? (
        <StepLayer testID="order-adding" top dir={1}>
          <KeyboardSpace>
            <GoodsPicker title={t("Добавить товар", "Mahsulot qo'shish")} subtitle={order.shop?.name ?? order.orderNumber} top products={edit.goods} query={edit.catalog} values={edit.values} count={kept.length} total={total}
              action={t("Готово", "Tayyor")} onBack={() => setStep("back")} onDone={() => setStep("back")} onBump={bump} onPut={put} />
          </KeyboardSpace>
        </StepLayer>
      ) : null}
      <AmountWindow product={typing ? productOf(typing) : null} value={typing?.amount ?? 0} onSave={(p, amount) => { if (amount <= 0 && typing) drop(typing); else put(p, amount); }} onClose={() => setTyping(null)} />
    </>
  );
}
