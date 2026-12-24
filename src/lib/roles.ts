/** Кто есть кто: название роли и её значок. */
import type Feather from "@expo/vector-icons/Feather";

export type IconName = keyof typeof Feather.glyphMap;

export const roleMetaFor = (t: (ru: string, uz: string) => string): Record<string, { label: string; icon: IconName }> => ({
  agent: { label: t("Агент", "Agent"), icon: "truck" },
  supervisor: { label: t("Супервайзер", "Supervayzer"), icon: "eye" },
  ceo: { label: t("Руководитель", "Rahbar"), icon: "briefcase" },
  operator: { label: t("Оператор", "Operator"), icon: "headphones" },
  merchandiser: { label: t("Мерчандайзер", "Merchandayzer"), icon: "tag" },
  courier: { label: t("Курьер", "Kuryer"), icon: "truck" },
});

/** Порядок в списке всех: сначала те, кто работает в поле. */
const ORDER = ["agent", "merchandiser", "courier", "supervisor", "operator", "ceo"];
export const roleOrder = (role: string): number => { const i = ORDER.indexOf(role); return i < 0 ? ORDER.length : i; };
