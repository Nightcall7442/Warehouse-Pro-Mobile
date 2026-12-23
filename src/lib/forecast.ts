/** Прогноз плана словами: те же слова и цвета, что у прогноза на сайте. */
import type { ForecastLine, ForecastTone, PlanForecast } from "../api";
import type { StateTone } from "../components/kit/Group";

export const FORECAST_TONE: Record<ForecastTone, StateTone> = { green: "success", yellow: "warning", red: "danger", early: "muted", none: "muted" };

export function forecastWord(tone: ForecastTone, t: (ru: string, uz: string) => string): string {
  switch (tone) {
    case "green": return t("Выполнит", "Bajariladi");
    case "yellow": return t("Чуть не дотянет", "Biroz yetmaydi");
    case "red": return t("Не дотянет", "Yetmaydi");
    case "early": return t("Рано судить", "Hukm qilishga erta");
    default: return t("Нет плана", "Reja yo'q");
  }
}

/** Доля плана, уже проданная. Плана нет — null, а не ноль. */
export const planShare = (line: Pick<ForecastLine, "fact" | "plan">): number | null => (line.plan && line.plan > 0 ? line.fact / line.plan : null);

/** Кого назвать на главной: кто не дотягивает, худшие впереди (порядок даёт сервер). */
export const lagging = (f: PlanForecast, most = 3): PlanForecast["agents"] => f.agents.filter(a => a.tone === "red" || a.tone === "yellow").slice(0, most);

/** Рисовать нечего: ни у фирмы, ни у людей плана нет. */
export const noPlans = (f: PlanForecast): boolean => !f.company.plan && f.agents.every(a => !a.plan);
