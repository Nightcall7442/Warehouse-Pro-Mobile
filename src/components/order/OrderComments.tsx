/**
 * Переписка по заказу.
 *
 * Обе ручки (order.listComments, order.addComment) открыты агенту и не
 * вызывались из приложения ниоткуда: переписка велась в вебе, а агент, которого
 * она касается, её не видел и ответить не мог. Сюда пишут то, что не помещается
 * в поля заказа: «магазин просит заменить позицию», «чек у меня».
 *
 * Ветки сервера показаны с отступом — иначе ответ выглядит новым сообщением ни
 * о чём, — а отвечать именно в ветку на телефоне незачем: по одному заказу это
 * несколько строк.
 */
import React, { useState } from "react";
import { ActivityIndicator, Text, TextInput, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addOrderComment, getOrderComments, type OrderComment } from "../../api";
import { useLeaveGuard } from "../../hooks/useLeaveGuard";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { whenAt } from "../../lib/dates";
import { errorText } from "../../lib/error-text";
import { haptic } from "../../lib/haptics";
import { notify } from "../../store/toast";
import { useThemeColors } from "../../store/theme";
import { Radii, Sizes, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { PersonFace } from "../director/PersonFace";
import { Group, SectionHead } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { useWell } from "../kit/tone";

/** Столько принимает сервер. Обрезать молча нельзя: человек потерял бы хвост и не узнал об этом. */
const LONGEST = 2000;

const flatten = (nodes: readonly OrderComment[], depth = 0): { c: OrderComment; depth: number }[] =>
  nodes.flatMap(c => [{ c, depth }, ...flatten(c.replies ?? [], depth + 1)]);

export function OrderComments({ orderId, onWrite }: {
  orderId: number;
  /** Начали и закончили писать: страница подвигает поле над клавиатурой. */
  onWrite?: (writing: boolean) => void;
}) {
  const colors = useThemeColors();
  const well = useWell();
  const today = useToday();
  const t = useT();
  const lang = useLang();
  const qc = useQueryClient();
  const [draft, setDraft] = useState("");
  const text = draft.trim();
  // Набранное и не отправленное пропадало от одного нажатия «назад».
  useLeaveGuard(text.length > 0, {
    title: t("Сообщение не отправлено", "Xabar yuborilmagan"),
    text: t("Если уйти, набранное пропадёт.", "Chiqsangiz, yozilgani yo'qoladi."),
  });

  const q = useQuery({ queryKey: ["orderComments", orderId], queryFn: () => getOrderComments(orderId), retry: false });
  const add = useMutation({
    mutationFn: (content: string) => addOrderComment(orderId, content),
    onSuccess: () => {
      haptic("success");
      setDraft("");
      void qc.invalidateQueries({ queryKey: ["orderComments", orderId] });
    },
    onError: e => { haptic("error"); notify.error(errorText(e)); },
  });
  const said = flatten(q.data ?? []);
  const small = { fontFamily: Typography.fontRegular, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary } as const;

  return (
    <View>
      <SectionHead title={t("Переписка", "Yozishmalar")} count={said.length ? String(said.length) : undefined} />
      <Group testID="order-comments">
        {said.map(({ c, depth }) => {
          const name = c.userName ?? t("Сотрудник", "Xodim");
          return (
            <View key={c.id} style={{ flexDirection: "row", gap: Spacing.md, paddingRight: Spacing.lg, paddingLeft: Spacing.lg + Math.min(depth, 2) * Spacing.xl, paddingVertical: Spacing.md }}>
              <PersonFace id={c.userId} name={name} photo={c.userAvatar} size={36} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: Spacing.sm }}>
                  <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.primary }}>{name}</Text>
                  <Text numberOfLines={1} style={{ flexShrink: 0, fontFamily: Typography.fontRegular, fontSize: 12.5, lineHeight: 17, color: colors.text.tertiary, fontVariant: ["tabular-nums"] }}>{whenAt(c.createdAt, lang, today)}</Text>
                </View>
                <Text selectable style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.md, lineHeight: 21, color: colors.text.primary }}>{c.content}</Text>
              </View>
            </View>
          );
        })}
        {said.length ? null : q.isError ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}>
            <Text style={[small, { flex: 1 }]}>{errorText(q.error)}</Text>
            <MiniButton label={t("Повторить", "Qayta urinish")} busy={q.isFetching} onPress={() => { void q.refetch(); }} />
          </View>
        ) : (
          <View style={{ paddingHorizontal: Spacing.lg, paddingVertical: Spacing.base, alignItems: "flex-start" }}>
            {q.isLoading ? <ActivityIndicator size="small" color={colors.accent.primary} /> : <Text style={small}>{t("Пока ничего не писали", "Hali hech narsa yozilmagan")}</Text>}
          </View>
        )}
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: Spacing.sm, padding: Spacing.md }}>
          <TextInput
            testID="order-comment" value={draft} onChangeText={setDraft} multiline maxLength={LONGEST} maxFontSizeMultiplier={1.3}
            onFocus={() => onWrite?.(true)} onBlur={() => onWrite?.(false)}
            placeholder={t("Написать по заказу…", "Buyurtma bo'yicha yozish…")} placeholderTextColor={colors.text.tertiary} selectionColor={colors.accent.primary}
            style={{
              flex: 1, minHeight: Sizes.touchTarget, maxHeight: 120, paddingHorizontal: Spacing.base, paddingVertical: 11, borderRadius: Radii.xl, borderCurve: "continuous",
              backgroundColor: well, fontFamily: Typography.fontRegular, fontSize: 16, lineHeight: 21, color: colors.text.primary,
            }}
          />
          <PressableScale testID="order-comment-send" onPress={() => add.mutate(text)} disabled={!text || add.isPending} haptic="light" accessibilityLabel={t("Отправить сообщение", "Xabar yuborish")}
            style={{ width: Sizes.touchTarget, height: Sizes.touchTarget, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", backgroundColor: text ? colors.brand.primary : well }}>
            {add.isPending ? <ActivityIndicator size="small" color={colors.brand.ink} /> : <Feather name="send" size={18} color={text ? colors.brand.ink : colors.text.tertiary} />}
          </PressableScale>
        </View>
      </Group>
    </View>
  );
}
