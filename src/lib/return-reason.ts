/**
 * Почему вернули товар.
 *
 * На сервер уходит код, и в карточке заказа, накладной и у агента в Telegram
 * стоял он же: «wrong_client». Слова — здесь и на сервере одни
 * (contracts/entity-labels). Чужой текст и незнакомый код — как есть.
 */
import type { Lang } from "../i18n";

const REASONS: Record<string, readonly [ru: string, uz: string]> = {
  changed_mind: ["Передумал", "Fikridan qaytdi"], // i18n-ignore: пара ru/uz
  no_space: ["Не влезло в машину", "Mashinaga sig'madi"], // i18n-ignore: пара ru/uz
  damaged: ["Товар испорчен", "Tovar buzilgan"], // i18n-ignore: пара ru/uz
  wrong_item: ["Не тот товар", "Boshqa tovar"], // i18n-ignore: пара ru/uz
  wrong_client: ["Не тот клиент", "Boshqa mijoz"], // i18n-ignore: пара ru/uz
  other: ["Другое", "Boshqa sabab"], // i18n-ignore: пара ru/uz
};

export const RETURN_REASONS = Object.keys(REASONS);

export function returnReasonText(reason: string | null | undefined, lang: Lang): string {
  const text = reason?.trim() ?? "";
  return REASONS[text]?.[lang === "uz" ? 1 : 0] ?? text;
}
