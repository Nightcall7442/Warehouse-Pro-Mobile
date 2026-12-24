/** Сервер не принял, и вот почему: наверху страницы, где это исправляют. */
import React from "react";
import { useT } from "../i18n";
import { useThemeColors } from "../store/theme";
import { Group, IconTile, Row } from "./kit/Group";

export function RefusalNote({ why }: { why: string | null }) {
  const t = useT();
  const colors = useThemeColors();
  if (!why) return null;
  return (
    <Group testID="fix-why">
      <Row lead={<IconTile icon="alert-circle" tone="coral" />} title={t("Сервер не принял", "Server qabul qilmadi")} note={{ text: why, color: colors.text.secondary, lines: 6 }} />
    </Group>
  );
}
