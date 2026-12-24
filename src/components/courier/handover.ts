/** Слова, цвета и поля экрана сдачи — отдельно от карточек. */
import type { useT } from "../../i18n";
import type { DeliveryResult } from "../../lib/delivery-validation";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, soft } from "../../theme";

type T = ReturnType<typeof useT>;

/** Исходы, которые выбирает курьер. */
export type Outcome = Exclude<DeliveryResult, "unpaid">;
export type PayWay = "cash" | "card" | "transfer";

// Четвёртый оттенок: успех, предупреждение и опасность уже заняты, а частичный
// возврат обязан отличаться от всех трёх.
const PARTIAL_RETURN = "#f09050";

/** Слово исхода — одно и на кнопке выбора, и в сообщении после отправки. */
export function outcomeLabel(t: T, result: Outcome): string {
  switch (result) {
    case "paid": return t("100% оплачен", "100% to'langan");
    case "partial_paid": return t("Частично оплачен", "Qisman to'langan");
    case "returned": return t("Возврат", "Qaytarish");
    default: return t("Частичный возврат", "Qisman qaytarish");
  }
}

export function outcomeColor(colors: ReturnType<typeof useThemeColors>, result: Outcome): string {
  switch (result) {
    case "paid": return colors.status.success;
    case "partial_paid": return colors.status.warning;
    case "returned": return colors.status.danger;
    default: return PARTIAL_RETURN;
  }
}

/** Поле, утопленное в карточку. */
export function useFieldStyle() {
  const colors = useThemeColors();
  const { isDark } = useThemeStore();
  return { paddingHorizontal: 12, color: colors.text.primary, backgroundColor: colors.bg.input, borderRadius: Radii.lg, ...soft(isDark).inset };
}
