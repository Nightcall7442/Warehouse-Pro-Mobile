import { useMemo, useState } from "react";
import { View, Text, Modal, Pressable, TextInput, ScrollView } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Typography, Spacing, Radii, safeBottomPadding, soft } from "../../theme";
import { Button } from "../ui";
import { useT, useLang } from "../../i18n";
import type { Delivery } from "../../api";
import {
  DELIVERY_FAIL_REASONS, DELIVERY_FAIL_NOTE_MAX, deliveryFailInputError, deliveryFailLabel,
  type DeliveryFailReason,
} from "../../lib/delivery-fail-reason";
import { failChoice, type FailChoice } from "../../lib/courier-route";
import { rescheduleDays } from "../../lib/business-day";

/*
  «Почему не доставлено?» — окно курьера у магазина.

  ── Что было ───────────────────────────────────────────────────────────────

  Три русские фразы кнопками и «Другое» свободным текстом. Сервер хранил
  фразу строкой: отчёт не мог сложить попытки по причинам, а «приезжайте
  завтра» звучало как срыв — заказ снимался с курьера и уходил в офис, хотя
  магазин просто просил другой день.

  ── Как теперь ─────────────────────────────────────────────────────────────

  Причина — одна из общего с вебом списка (lib/delivery-fail-reason), для
  «Другое» — обязательное пояснение, для остальных — по желанию. Ниже —
  «Перенести на…»: завтра, послезавтра или любой день недели вперёд. С днём
  отметка становится переносом: заказ остаётся за курьером и вернётся в его
  список в этот день, в KPI «Сорвано» не идёт.

  Без причины кнопка глухая; без связи отметка ложится в очередь тем же
  путём, что «Доставлено».

  ── «Просили привезти в другой день» ────────────────────────────────────────

  Причина сама ставит «Завтра»: без дня она уходила срывом — заказ снимался
  с курьера и уходил в офис, хотя магазин просто просил другой день. День
  можно сменить или снять (магазин дня не назвал — тогда решает офис), и
  подсказка говорит, чем это кончится.

  ── Перенос до выезда (mode="reschedule") ───────────────────────────────────

  С карточки «ожидает доставки»: магазин звонит утром «привезите в пятницу».
  Сразу «Завтра» и «Просили другой день»; без дня кнопка глухая — срыв
  отсюда не ставится, заказ ещё на складе.
*/

export type FailSheetMode = "fail" | "reschedule";

export function FailReasonSheet({ order, mode = "fail", onCancel, onConfirm }: {
  order: Delivery | null;
  mode?: FailSheetMode;
  onCancel: () => void;
  onConfirm: (order: Delivery, choice: FailChoice) => void;
}) {
  // Каждое открытие — с чистого листа: причина прошлой точки не наследуется.
  if (!order) return null;
  return <SheetBody key={`${order.id}-${mode}`} order={order} mode={mode} onCancel={onCancel} onConfirm={onConfirm} />;
}

function SheetBody({ order, mode, onCancel, onConfirm }: {
  order: Delivery;
  mode: FailSheetMode;
  onCancel: () => void;
  onConfirm: (order: Delivery, choice: FailChoice) => void;
}) {
  const colors = useThemeColors();
  const { isDark } = useThemeStore();
  const insets = useSafeAreaInsets();
  const t = useT();
  const lang = useLang();
  const moving = mode === "reschedule";
  // Дни считаются при открытии окна: курьер не держит его открытым до полуночи.
  const days = useMemo(() => rescheduleDays(new Date(), lang), [lang]);
  const [code, setCode] = useState<DeliveryFailReason | null>(moving ? "asked_reschedule" : null);
  const [note, setNote] = useState("");
  const [date, setDate] = useState<string | null>(moving ? days[0]?.date ?? null : null);
  const [moreDays, setMoreDays] = useState(false);

  const pickCode = (r: DeliveryFailReason) => {
    setCode(r);
    // «Просили другой день» — сразу «Завтра»: иначе ушло бы срывом.
    if (r === "asked_reschedule" && !date) setDate(days[0]?.date ?? null);
  };

  // До выезда — только перенос: без дня отметки нет.
  const choice = moving && !date ? null : failChoice(code, note, date);
  const problem = code ? deliveryFailInputError(code, note) : null;
  const hint = moving && !date
    ? t("Выберите день — заказ останется за вами", "Kunni tanlang — buyurtma sizda qoladi")
    : code === null
    ? t("Выберите причину — без неё отметку не поставить", "Sababni tanlang — usiz belgi qo'yib bo'lmaydi")
    : problem === "note_required"
    ? t("Для «Другое» напишите коротко, что случилось", "«Boshqa» uchun nima bo'lganini qisqa yozing")
    : problem === "note_too_long"
    ? t(`Не длиннее ${DELIVERY_FAIL_NOTE_MAX} знаков`, `${DELIVERY_FAIL_NOTE_MAX} belgidan oshmasin`)
    : date
    ? t(`Заказ останется за вами и вернётся в список: ${days.find(d => d.date === date)?.label ?? date}`,
        `Buyurtma sizda qoladi va ro'yxatga qaytadi: ${days.find(d => d.date === date)?.label ?? date}`)
    : code === "asked_reschedule"
    ? t("Без дня заказ уйдёт в офис — выберите день, если магазин его назвал", "Kunsiz buyurtma ofisga qaytadi — do'kon kunni aytgan bo'lsa, tanlang")
    : null;

  const confirm = () => {
    if (!choice) return;
    onConfirm(order, choice);
  };

  const chip = (key: string, label: string, on: boolean, onPress: () => void, testID?: string) => (
    <Pressable
      key={key}
      testID={testID}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      style={{
        minHeight: 44, paddingHorizontal: 14, justifyContent: "center", borderRadius: Radii.lg,
        backgroundColor: on ? colors.brand.primaryDim : colors.bg.card,
        ...(on ? soft(isDark).insetSm : soft(isDark).raisedSm),
      }}
    >
      <Text style={{ fontFamily: on ? Typography.fontBold : Typography.fontMedium, fontSize: Typography.size.sm, color: on ? colors.accent.primary : colors.text.secondary }}>
        {label}
      </Text>
    </Pressable>
  );

  // Завтра и послезавтра — всегда; остальные дни недели — по «Другой день».
  const shownDays = moreDays ? days : days.slice(0, 2);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onCancel}>
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable
          onPress={onCancel}
          accessibilityLabel={t("Закрыть", "Yopish")}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg.overlayDark }}
        />
        <View
          testID="fail-sheet"
          style={{
            backgroundColor: colors.bg.secondary,
            borderTopLeftRadius: Radii.xxl, borderTopRightRadius: Radii.xxl,
            ...soft(isDark).raisedLg,
            paddingHorizontal: Spacing.base, paddingTop: Spacing.lg,
            paddingBottom: safeBottomPadding(insets.bottom, Spacing.base),
            maxHeight: "92%",
          }}
        >
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text accessibilityRole="header" style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.xl, color: colors.text.primary }}>
              {moving ? t("Перенести на другой день", "Boshqa kunga ko'chirish") : t("Почему не доставлено?", "Nega yetkazilmadi?")}
            </Text>
            <Text numberOfLines={1} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.tertiary, marginTop: 2 }}>
              {t("Заказ", "Buyurtma")} {order.orderNumber}{order.shopName ? ` → ${order.shopName}` : ""}
            </Text>

            <View accessibilityRole="radiogroup" accessibilityLabel={t("Причина", "Sabab")} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: Spacing.base }}>
              {DELIVERY_FAIL_REASONS.map(r => chip(r, deliveryFailLabel(r, lang), code === r, () => pickCode(r), `fail-${r}`))}
            </View>

            <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.xs, color: colors.text.secondary, marginTop: Spacing.md, marginBottom: 6 }}>
              {code === "other" ? t("Что случилось", "Nima bo'ldi") : t("Пояснение (необязательно)", "Izoh (ixtiyoriy)")}
            </Text>
            <TextInput
              testID="fail-note"
              value={note}
              onChangeText={setNote}
              multiline
              maxLength={DELIVERY_FAIL_NOTE_MAX}
              placeholder={t("Коротко: после обеда, сторож не пустил…", "Qisqa: tushlikdan keyin, qorovul kiritmadi…")}
              placeholderTextColor={colors.text.tertiary}
              style={{
                minHeight: 56, borderRadius: Radii.md,
                backgroundColor: colors.bg.input, color: colors.text.primary, ...soft(isDark).inset,
                paddingHorizontal: 12, paddingVertical: 10,
                fontFamily: Typography.fontRegular, fontSize: Typography.size.base, textAlignVertical: "top",
              }}
            />

            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: Spacing.base }}>
              <Feather name="calendar" size={14} color={colors.text.secondary} />
              <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.xs, color: colors.text.secondary }}>
                {moving ? t("На какой день", "Qaysi kunga") : t("Перенести на другой день (необязательно)", "Boshqa kunga ko'chirish (ixtiyoriy)")}
              </Text>
            </View>
            <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
              {/* Нажатие на выбранный день снимает выбор: «передумал переносить». */}
              {shownDays.map(d => chip(d.date, d.label, date === d.date, () => setDate(date === d.date && !moving ? null : d.date), `fail-day-${d.date}`))}
              {!moreDays && chip("more", t("Другой день", "Boshqa kun"), false, () => setMoreDays(true), "fail-day-more")}
            </View>

            {hint && (
              <Text testID="fail-hint" accessibilityLiveRegion="polite" style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.tertiary, marginTop: Spacing.md }}>
                {hint}
              </Text>
            )}

            <View style={{ flexDirection: "row", gap: 10, marginTop: Spacing.base }}>
              <Button variant="secondary" onPress={onCancel} style={{ flex: 1 }}>{t("Отмена", "Bekor")}</Button>
              {date || moving ? (
                <Button testID="fail-confirm" variant="primary" icon="calendar" onPress={confirm} disabled={!choice} style={{ flex: 1 }}>
                  {t("Перенести", "Ko'chirish")}
                </Button>
              ) : (
                <Button testID="fail-confirm" variant="danger" icon="x-circle" onPress={confirm} disabled={!choice} style={{ flex: 1 }}>
                  {t("Не доставлено", "Yetkazilmadi")}
                </Button>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
