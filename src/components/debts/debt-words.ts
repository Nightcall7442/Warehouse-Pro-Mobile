/** Возраст долга словами и цветом — одинаково у агента и у офиса. */
import { useT } from "../../i18n";
import { bucketOf } from "../../lib/debtors";
import { plural } from "../../lib/plural";
import { useThemeColors } from "../../store/theme";

export function useDebtAge(): { words: (days: number) => string; color: (days: number | null) => string } {
  const t = useT();
  const colors = useThemeColors();
  return {
    words: days => (days === 0 ? t("сегодня", "bugun") : t(`${days}\u00a0${plural(days, "день", "дня", "дней")}`, `${days}\u00a0kun`)),
    color: days => {
      const bucket = bucketOf(days);
      return bucket === "d0_7" ? colors.text.secondary : bucket === "d8_30" ? colors.status.warningInk : colors.status.dangerInk;
    },
  };
}
