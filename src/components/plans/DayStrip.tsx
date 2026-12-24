/** Ход дня у агента: сколько визитов пройдено, осталось и отложено. */
import React from "react";
import { useThemeColors } from "../../store/theme";
import { useT } from "../../i18n";
import type { DayPlan } from "../../lib/day-plan";
import { dots } from "../../lib/text";
import { SegmentStrip } from "../kit/SegmentStrip";

export function DayStrip({ day, loading }: { day: DayPlan; loading: boolean }) {
  const t = useT();
  const colors = useThemeColors();
  const done = day.passed.length, left = day.ahead.length, later = day.postponed.length;
  return (
    <SegmentStrip
      loading={loading} done={done} total={day.total}
      runs={[[colors.status.success, done], [colors.brand.primary, left > 0 ? 1 : 0], [colors.border.strong, Math.max(0, left - 1)], [colors.status.warning, later]]}
      title={t(`Пройдено ${done} из ${day.total}`, `${day.total} tadan ${done} tasi bajarildi`)}
      note={dots(left > 0 && t(`осталось ${left}`, `${left} ta qoldi`), later > 0 && t(`отложено ${later}`, `${later} ta keyinga`))}
    />
  );
}
