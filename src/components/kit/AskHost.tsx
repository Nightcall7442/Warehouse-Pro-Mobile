/**
 * Вопрос в виде приложения: заголовок, пояснение и ответы (lib/ask).
 *
 * Мимо шторки, «назад» и бросок вниз — это «Отмена». Но только если «Отмена»
 * ничего не делает: у «Продолжить черновик?» она стирает набранное, а у «Заказ
 * НЕ сохранён» её нет вовсе — такие ждут нажатия, как ждало системное окно.
 */
import React, { useEffect } from "react";
import { Text, View } from "react-native";
import { answer, forget, useQuestions, type AskButton, type Question } from "../../lib/ask";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { MiniButton } from "./MiniButton";
import { Sheet } from "./Sheet";

/** Длиннее — в половину узкого экрана не помещается: кнопки встают столбиком. */
const HALF = 14;

/** Корень. По одному: следующий вопрос выезжает, когда уехал прежний. */
export function AskHost() {
  const q = useQuestions(s => s.list[0]);
  useEffect(() => {
    useQuestions.setState({ mounted: true });
    return () => useQuestions.setState({ mounted: false, list: [] });
  }, []);
  return q ? <AskSheet key={q.id} q={q} /> : null;
}

function AskSheet({ q }: { q: Question }) {
  const colors = useThemeColors();
  const no = q.buttons.find(b => b.style === "cancel");
  const acts = q.buttons.filter(b => b !== no);
  const mute = no !== undefined && !no.onPress;
  const stacked = q.buttons.length > 2 || q.buttons.some(b => (b.text ?? "").length > HALF);

  const button = (b: AskButton, tone: "solid" | "brand" | "danger" | "quiet") => (
    <MiniButton key={b.text} grow={!stacked} height={52} tone={tone} label={b.text} icon={stacked ? b.icon : undefined} onPress={() => answer(q.id, b)} />
  );
  // Главное действие одно и залито; опасное — красным, и рядом с ним залитого нет.
  const yes = acts.map((b, i) => button(b, b.style === "destructive" ? "danger" : i === 0 ? "solid" : "brand"));
  const stay = no ? button(no, "quiet") : null;

  return (
    <Sheet testID="ask" visible={!q.answered} locked={!mute} closable={mute} onClose={() => { if (mute) answer(q.id); }} onGone={() => forget(q.id)}
      footer={<View style={{ flexDirection: stacked ? "column" : "row", gap: Spacing.sm }}>{stacked ? <>{yes}{stay}</> : <>{stay}{yes}</>}</View>}>
      <View accessibilityLiveRegion="assertive" style={{ gap: Spacing.xs, paddingTop: Spacing.xs, paddingBottom: Spacing.sm }}>
        <Text accessibilityRole="header" style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.xl, lineHeight: 26, color: colors.text.primary }}>{q.title}</Text>
        {q.text ? <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.base, lineHeight: 21, color: colors.text.secondary }}>{q.text}</Text> : null}
      </View>
    </Sheet>
  );
}
