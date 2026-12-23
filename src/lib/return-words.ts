/** Возвраты словами — теми же, что на сайте: причина, состояние и куда товар денется по умолчанию. */
import type { Return } from "../api";
import type { StateTone } from "../components/kit/Group";

type T = (ru: string, uz: string) => string;

export function returnReason(reason: string, t: T): string {
  switch (reason) {
    case "defect": return t("Брак", "Brak");
    case "wrong_item": return t("Не тот товар", "Noto'g'ri mahsulot");
    case "expired": return t("Истёк срок", "Muddati o'tgan");
    case "damaged": return t("Повреждён", "Shikastlangan");
    default: return t("Другое", "Boshqa");
  }
}

export function returnState(status: Return["status"], t: T): { label: string; tone: StateTone } {
  switch (status) {
    case "pending": return { label: t("На рассмотрении", "Ko'rib chiqilmoqda"), tone: "warning" };
    case "approved": return { label: t("Одобрен", "Tasdiqlangan"), tone: "info" };
    case "rejected": return { label: t("Отклонён", "Rad etilgan"), tone: "danger" };
    default: return { label: t("Проведён", "O'tkazilgan"), tone: "success" };
  }
}

/** Брак, просрочку и порчу на полку не кладут — то же правило, что у сервера. */
export const spoiled = (reason: string): boolean => reason === "defect" || reason === "expired" || reason === "damaged";
