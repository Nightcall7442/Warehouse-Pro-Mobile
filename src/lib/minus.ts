/** Вычет в столбике сумм: настоящий минус, а не дефис — среди цифр дефис теряется. */
import { formatMoney } from "../store/branding";

export const minus = (n: number): string => (n ? "−" : "") + formatMoney(Math.abs(n));
