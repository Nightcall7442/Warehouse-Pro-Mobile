/** Каким цветом показать состояние заказа — тон, а не число: сам цвет даёт тема. */
import type { StateTone } from "../components/kit/Group";
import type { Tone } from "../components/kit/tone";

const PILL: Record<string, StateTone> = {
  new: "info",
  processing: "warning",
  pending: "warning",
  shipped: "indigo",
  delivered: "success",
  cancelled: "danger",
  returned: "danger",
};

/** Плашка со словом: слово рядом, поэтому у похожих состояний цвет общий. */
export const orderTone = (status: string | null | undefined): StateTone => PILL[status ?? ""] ?? "muted";

const SLICE: Record<string, Tone> = {
  new: "blue",
  processing: "amber",
  pending: "orange",
  shipped: "indigo",
  delivered: "green",
  cancelled: "red",
  returned: "pink",
};

/** Доля в кольце: здесь состояние узнают по цвету, поэтому у каждого он свой. */
export const orderSlice = (status: string): Tone => SLICE[status] ?? "purple";
