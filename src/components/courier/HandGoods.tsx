/** Что с товаром: забрали всё, вернули часть или всё. Состав виден при любом ответе — по нему сверяют на месте. */
import React, { useState } from "react";
import { Text, TextInput, View, type TextStyle } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useLang, useT } from "../../i18n";
import type { HandoverItem, Taken } from "../../lib/handover";
import type { HandoverState } from "../../hooks/useHandoverForm";
import { clampQty } from "../../lib/order-money";
import { plural } from "../../lib/plural";
import { RETURN_REASONS, returnReasonText } from "../../lib/return-reason";
import { formatQty, unitShort } from "../../lib/units";
import { formatMoney } from "../../store/branding";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { ChipWrap } from "../kit/ChipWrap";
import { ChoiceTiles } from "../kit/ChoiceTiles";
import { Group, Row, SectionHead } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { ProductPic } from "../kit/ProductPic";
import { OnBackdrop } from "../kit/tone";

/** Длинный заказ отодвигал деньги на второй экран: сначала несколько строк, остальное — по нажатию. */
const SHOWN = 4;

export function HandGoods({ items, hand }: { items: readonly HandoverItem[]; hand: HandoverState }) {
  const { form, set, typeBack, stepBack } = hand;
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const [all, setAll] = useState(false);
  const { taken } = form;
  // Считать возврат по скрытым строкам нельзя.
  const shown = all || taken === "part" || items.length <= SHOWN + 1 ? items : items.slice(0, SHOWN);
  const rest = items.length - shown.length;
  return (
    <OnBackdrop value><View>
      <SectionHead title={t("Товар", "Tovar")} count={items.length ? String(items.length) : undefined} />
      <ChoiceTiles<Taken>
        testID="taken" label={t("Что с товаром", "Tovar nima bo'ldi")} value={taken} onChange={next => set({ taken: next })}
        items={[
          { key: "all", icon: "package", label: t("Забрали всё", "Hammasini oldi") },
          { key: "part", icon: "corner-up-left", label: t("Вернули часть", "Bir qismini qaytardi") },
          { key: "none", icon: "x-circle", label: t("Вернули всё", "Hammasini qaytardi") },
        ]}
      />
      <Group testID="deliver-items" style={{ marginTop: Spacing.md }}>
        {shown.map(item => <Line key={item.id} item={item} taken={taken} back={form.returned[item.id]} onType={typeBack} onStep={stepBack} />)}
        {rest > 0 ? <Row title={t(`Ещё ${rest} ${plural(rest, "товар", "товара", "товаров")}`, `Yana ${rest} ta tovar`)} chevron="down" onPress={() => setAll(true)} testID="deliver-items-more" /> : null}
      </Group>
      {taken === "all" ? null : (
        <View style={{ marginTop: Spacing.lg }}>
          <Text style={{ marginBottom: Spacing.sm, marginLeft: Spacing.xs, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary }}>{t("Почему вернули", "Nega qaytarishdi")}</Text>
          <ChipWrap testID="reason" label={t("Почему вернули", "Nega qaytarishdi")} value={form.reason} onChange={reason => set({ reason })} items={RETURN_REASONS.map(key => ({ key, label: returnReasonText(key, lang) }))} />
        </View>
      )}
    </View></OnBackdrop>
  );
}

function Line({ item, taken, back, onType, onStep }: { item: HandoverItem; taken: Taken; back: string | undefined; onType: HandoverState["typeBack"]; onStep: HandoverState["stepBack"] }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const ordered = Number(item.quantity), unit = unitShort(item.unit, lang);
  const returned = taken === "none" ? ordered : taken === "part" ? clampQty(back, ordered) : 0;
  const name = item.productName ?? t("Товар", "Tovar");
  const small: TextStyle = { fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary, fontVariant: ["tabular-nums"] };
  return (
    <View testID={`deliver-item-${item.id}`} style={{ gap: Spacing.sm, paddingHorizontal: Spacing.base, paddingVertical: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
        <ProductPic photo={item.photoUrl} size={42} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, lineHeight: 19, color: colors.text.primary }}>{name}</Text>
          <Text style={small}>{formatMoney(item.unitPrice)}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, lineHeight: 21, color: returned >= ordered ? colors.text.tertiary : colors.text.primary, textDecorationLine: returned >= ordered ? "line-through" : undefined, fontVariant: ["tabular-nums"] }}>{formatQty(ordered)} {unit}</Text>
          {returned > 0 ? <Text style={[small, { color: colors.status.warningInk }]}>{t(`вернули ${formatQty(returned)}`, `qaytdi ${formatQty(returned)}`)}</Text> : null}
        </View>
      </View>
      {taken === "part" ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: Spacing.sm }}>
          <Text numberOfLines={1} style={[small, { flex: 1, paddingLeft: 42 + Spacing.md }]}>{t("Вернули", "Qaytdi")}</Text>
          <MiniButton tone="quiet" icon="minus" height={44} accessibilityLabel={t(`${name}: вернули меньше`, `${name}: kamroq qaytdi`)} disabled={returned <= 0} style={returned <= 0 ? { opacity: 0.4 } : undefined} onPress={() => onStep(item.id, ordered, -1)} testID={`return-minus-${item.id}`} />
          <TextInput
            testID={`return-qty-${item.id}`} accessibilityLabel={t(`${name}: сколько вернули`, `${name}: nechta qaytdi`)} value={back ?? ""} onChangeText={text => onType(item.id, ordered, text)} keyboardType="decimal-pad" selectTextOnFocus maxFontSizeMultiplier={1.2}
            placeholder="0" placeholderTextColor={colors.text.tertiary} selectionColor={colors.accent.primary}
            style={{ width: 72, height: 44, paddingVertical: 0, textAlign: "center", borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: colors.bg.input, ...soft(isDark).inset, fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: colors.text.primary, fontVariant: ["tabular-nums"] }}
          />
          <MiniButton tone="quiet" icon="plus" height={44} accessibilityLabel={t(`${name}: вернули больше`, `${name}: ko'proq qaytdi`)} disabled={returned >= ordered} style={returned >= ordered ? { opacity: 0.4 } : undefined} onPress={() => onStep(item.id, ordered, 1)} testID={`return-plus-${item.id}`} />
        </View>
      ) : null}
    </View>
  );
}

/** Строка о том, что деньги уже взяли, — и сколько взять ещё. */
export function Paid({ text }: { text: string }) {
  const colors = useThemeColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm, padding: Spacing.base, borderRadius: Radii.lg, borderCurve: "continuous", backgroundColor: colors.status.successDim }}>
      <Feather name="check-circle" size={18} color={colors.status.successInk} />
      <Text style={{ flex: 1, fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, lineHeight: 21, color: colors.status.successInk }}>{text}</Text>
    </View>
  );
}
