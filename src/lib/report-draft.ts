import type { SubmitReportInput } from "../api";
import type { ReportPhoto, VisitReport } from "../store/visit-queue";

type Checklist = SubmitReportInput["checklist"];

/** Отчёт мерчандайзера, пока его заполняют. Всё — по номеру товара: правка одной строки не пересобирает чек-лист. */
export interface ReportDraft {
  photos: ReportPhoto[];
  /** Ключа нет — не проверено; true — есть на полке; false — нет. */
  present: Record<number, boolean>;
  prices: Record<number, string>;
  promos: Record<number, string>;
  competitorNotes: string;
}

export const EMPTY_REPORT: ReportDraft = { photos: [], present: {}, prices: {}, promos: {}, competitorNotes: "" };

export const isFilled = (d: ReportDraft): boolean =>
  d.photos.length > 0 || Object.keys(d.present).length > 0 || d.competitorNotes.trim() !== "";

/**
 * Записанный отчёт: свой черновик, черновик прежней версии (снимки ссылками,
 * чек-лист списком) или отчёт, который ещё ждёт в очереди.
 */
export type SavedReport = Partial<Omit<ReportDraft, "photos">> & { photos?: (string | ReportPhoto)[]; checklist?: Checklist };

/** Записанное — обратно в форму. */
export function reportFrom(saved: SavedReport): ReportDraft {
  const draft: ReportDraft = {
    photos: (saved.photos ?? []).map(p => (typeof p === "string" ? { url: p } : p)),
    present: { ...saved.present }, prices: { ...saved.prices }, promos: { ...saved.promos },
    competitorNotes: saved.competitorNotes ?? "",
  };
  for (const { productId, present, price, promoNote } of saved.checklist ?? []) {
    draft.present[productId] = present;
    if (price) draft.prices[productId] = price;
    if (promoNote) draft.promos[productId] = promoNote;
  }
  return draft;
}

/**
 * Чек-лист для отправки. Только проверенные строки: «не смотрел» и «нет на
 * полке» уходили одним и тем же «нет», и отчёт ничего не говорил офису.
 */
export const checklistOf = (rows: { productId: number; productName: string }[], { present, prices, promos }: ReportDraft): Checklist =>
  rows.filter(r => r.productId in present).map(({ productId, productName }) => ({
    productId, productName, present: present[productId],
    // Цену и акцию набрали, а потом отметили «нет» — на полке их не видели.
    price: present[productId] ? prices[productId] || undefined : undefined,
    promoNote: present[productId] ? promos[productId] || undefined : undefined,
  }));

export const reportOf = (shopId: number, rows: { productId: number; productName: string }[], draft: ReportDraft): VisitReport => ({
  shopId, photos: draft.photos, checklist: checklistOf(rows, draft), competitorNotes: draft.competitorNotes.trim() || undefined,
});
