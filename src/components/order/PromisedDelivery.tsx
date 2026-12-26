import { useMemo } from "react";
import { View, Text, ScrollView } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Typography, Spacing, Radii, Sizes, soft } from "../../theme";
import {
  dayChoices,
  TIME_CHOICES,
  combineLocal,
  timesLeft,
  splitLocal,
  formatPromise,
  promiseState,
} from "../../lib/promised-delivery";
import { useMinute } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { PressableScale } from "../Animated";

/* ═══════════════════════════════════════════════════════════════════════════
   Обещанный срок доставки — выбор двумя рядами кнопок.

   ── Почему так, а не календарём ─────────────────────────────────────────────

   Календарь — это новая родная зависимость, а такое решение в проекте уже
   принималось однажды и в ту же сторону (lib/handover, dueChoices). И он здесь не
   нужен: агент не выбирает произвольное мгновение, он повторяет то, что
   сказал магазину вслух — «завтра утром», «в пятницу к обеду». Два касания
   большим пальцем против трёх с прицеливанием по колесу.

   ── Чего здесь нет ──────────────────────────────────────────────────────────

   Заранее выбранного дня. Пока агент не нажал сам, срока нет — и это законный
   ответ: «не обещали» и «обещали на сегодня» разные вещи, а подставленный
   срок стал бы его обещанием, которого он не давал, и срывом, которого не
   было.
   ═══════════════════════════════════════════════════════════════════════════ */

interface Props {
  /** Что стоит сейчас: ISO или null, если срок не называли. */
  value: string | null;
  /** Новый срок (ISO) или null — «снять обещание». */
  onChange: (v: string | null) => void;
  /** Статус заказа — чтобы сказать про просрочку. Пусто на оформлении. */
  status?: string;
  /** Когда довезли: без него «позже обещанного» не отличить от «вовремя». */
  deliveredAt?: string | null;
  /** Показывать ли ряды выбора. Закрытый заказ только показывает срок. */
  editable?: boolean;
  /** Ряды ещё не открыты: срок переносят редко, и на карточке заказа они ждут нажатия. */
  onOpen?: () => void;
  disabled?: boolean;
}

export function PromisedDelivery({
  value, onChange, status = "new", deliveredAt = null, editable = true, onOpen, disabled = false,
}: Props) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const lang = useLang();
  const now = useMinute();
  // Вечером «Сегодня» предлагать уже нечем — дня в ряду нет.
  const days = useMemo(() => dayChoices(new Date(now), 7, lang).map(d => ({ ...d, left: timesLeft(d.date, now) })).filter(d => d.left.length > 0), [now, lang]);
  const picked = splitLocal(value);
  // Прошедшего дня в ряду нет: новый час относится к ближайшему, где он впереди.
  const day = days.find(d => d.date === picked?.date);
  const state = promiseState(value, status, deliveredAt, new Date(now));

  const choose = (date: string, time: string) => {
    const made = combineLocal(date, time);
    if (made) onChange(made.toISOString());
  };

  /** Один чип на оба ряда: день и час выбирают одинаково. */
  const chip = (key: string, label: string, said: string, active: boolean, off: boolean, onPress: () => void) => (
    <PressableScale
      key={key} disabled={disabled || off} onPress={onPress} haptic="selection" accessibilityLabel={said} accessibilityState={{ selected: active }}
      style={{
        minHeight: Sizes.touchTarget, justifyContent: "center", paddingHorizontal: Spacing.base, borderRadius: Radii.full, opacity: off && !active ? 0.4 : 1,
        backgroundColor: active ? colors.brand.primary : colors.bg.card, ...(active ? null : soft(isDark).raisedSm),
      }}
    >
      <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: active ? colors.brand.ink : colors.text.primary, fontVariant: ["tabular-nums"] }}>{label}</Text>
    </PressableScale>
  );
  // Ряд уходит под край экрана, а не обрывается у полей страницы.
  const row = { gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: 4 } as const;
  const late = state.kind === "late" ? t("Просрочен", "Muddati o'tgan") : state.kind === "late_delivered" ? t("Довезли позже обещанного", "Va'dadan kech yetkazildi") : null;

  return (
    <View style={{ gap: Spacing.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: Spacing.sm, minHeight: 32, paddingHorizontal: Spacing.xs }}>
        <Text accessibilityRole="header" style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: colors.text.primary }}>{t("Обещанный срок", "Va'da qilingan muddat")}</Text>
        {onOpen ? (
          <PressableScale testID="promise-open" onPress={onOpen} haptic="light" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel={value ? t("Перенести обещанный срок", "Va'da muddatini ko'chirish") : t("Назвать срок доставки", "Yetkazish muddatini aytish")} style={{ marginLeft: "auto", minHeight: 32, justifyContent: "center" }}>
            <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.accent.primary }}>{value ? t("Перенести", "Ko'chirish") : t("Назначить", "Belgilash")}</Text>
          </PressableScale>
        ) : null}
        {!value && editable ? <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.base, color: colors.text.tertiary }}>{t("необязательно", "ixtiyoriy")}</Text> : null}
      </View>
      {value || !editable ? (
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: Spacing.sm, paddingHorizontal: Spacing.xs }}>
          <Feather name="clock" size={16} color={state.kind === "late" ? colors.status.dangerInk : colors.accent.primary} />
          <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, lineHeight: 22, color: colors.text.primary }}>{formatPromise(value, new Date(now), lang)}</Text>
          {late ? <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: state.kind === "late" ? colors.status.dangerInk : colors.text.secondary }}>{late}</Text> : null}
        </View>
      ) : null}

      {editable && (
        <>
          <ScrollView horizontal style={{ flexGrow: 0, flexShrink: 0, marginHorizontal: -Spacing.lg }} contentContainerStyle={row} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {/* Времени ещё нет — берём ближайшее из оставшихся: одно касание уже даёт осмысленный срок, а не половину выбора. */}
            {days.map(d => chip(d.date, d.label, t(`День доставки: ${d.label}`, `Yetkazish kuni: ${d.label}`), picked?.date === d.date, false,
              () => choose(d.date, picked && d.left.includes(picked.time) ? picked.time : d.left[0])))}
          </ScrollView>
          <ScrollView horizontal style={{ flexGrow: 0, flexShrink: 0, marginHorizontal: -Spacing.lg }} contentContainerStyle={row} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {TIME_CHOICES.map(tm => {
              // День ещё не выбран — ближайший, где этот час впереди: «к девяти» после обеда значит завтра.
              const on = day ? (day.left.includes(tm) ? day : undefined) : days.find(d => d.left.includes(tm));
              return chip(tm, tm, t(`Время доставки: ${tm}`, `Yetkazish vaqti: ${tm}`), picked?.time === tm, !on, () => { if (on) choose(on.date, tm); });
            })}
          </ScrollView>

          {/* Снять обещание — отдельная возможность: ошибочно поставленный срок иначе
              остаётся навсегда, а вместе с ним — посчитанная по нему просрочка. */}
          {value ? (
            <PressableScale disabled={disabled} onPress={() => onChange(null)} haptic="light" accessibilityLabel={t("Убрать обещанный срок", "Va'da muddatini olib tashlash")}
              style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start", paddingHorizontal: Spacing.xs }}>
              <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.accent.primary }}>{t("Убрать срок", "Muddatni olib tashlash")}</Text>
            </PressableScale>
          ) : null}
        </>
      )}
    </View>
  );
}
