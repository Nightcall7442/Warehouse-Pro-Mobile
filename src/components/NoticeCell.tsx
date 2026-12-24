/** Уведомление в списке: знак вида, заголовок со временем, под ними — текст во всю ширину. */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { AppNotification, NotificationType } from "../api";
import { useLang, useT } from "../i18n";
import { clock } from "../lib/dates";
import { noticeText } from "../lib/notices";
import { useThemeColors } from "../store/theme";
import { Spacing, Typography } from "../theme";
import { PressableRow } from "./Animated";
import { IconTile } from "./kit/Group";
import type { Tone } from "./kit/tone";

const SIGN: Record<NotificationType, { icon: React.ComponentProps<typeof IconTile>["icon"]; tone: Tone }> = {
  order: { icon: "shopping-bag", tone: "brand" },
  payment: { icon: "dollar-sign", tone: "green" },
  stock: { icon: "package", tone: "amber" },
  system: { icon: "info", tone: "blue" },
};

export function NoticeCell({ notice: n, goes, onPress }: {
  notice: AppNotification;
  /** Нажатие что-то откроет, а не только отметит прочитанным. */
  goes: boolean;
  onPress?: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const { title, message } = noticeText(n, lang);
  const sign = SIGN[n.type] ?? SIGN.system;
  const time = clock(n.createdAt);
  const pad = { flexDirection: "row", gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md } as const;
  const body = (
    <>
      <IconTile icon={sign.icon} tone={sign.tone} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", gap: Spacing.sm }}>
          <Text style={{ flex: 1, fontFamily: n.isRead ? Typography.fontMedium : Typography.fontBold, fontSize: Typography.size.md, lineHeight: 21, color: n.isRead ? colors.text.secondary : colors.text.primary }}>{title}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, height: 21 }}>
            {n.isRead ? null : <View testID={`unread-${n.id}`} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent.primary }} />}
            <Text maxFontSizeMultiplier={1.15} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.tertiary, fontVariant: ["tabular-nums"] }}>{time}</Text>
            {goes ? <Feather name="chevron-right" size={16} color={colors.text.tertiary} style={{ marginRight: -4 }} /> : null}
          </View>
        </View>
        {message ? <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.base, lineHeight: 20, color: n.isRead ? colors.text.tertiary : colors.text.secondary }}>{message}</Text> : null}
      </View>
    </>
  );
  const testID = `notice-${n.id}`;
  if (!onPress) return <View testID={testID} style={pad}>{body}</View>;
  const said = [n.isRead ? null : t("Не прочитано", "O'qilmagan"), title, message, time].filter(Boolean).join(". ");
  return <PressableRow testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={said} style={pad}>{body}</PressableRow>;
}
