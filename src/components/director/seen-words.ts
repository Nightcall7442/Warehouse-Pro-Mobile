/** «На связи», «связь была в 14:20» — словами; заряд называем, только когда он кончается. */
import { clock, dayKey, localDay } from "../../lib/dates";
import type { Seen } from "../../lib/team";
import { dots } from "../../lib/text";

export function seenWords(seen: Seen | null, t: (ru: string, uz: string) => string): string {
  if (!seen) return t("сегодня связи не было", "bugun aloqa bo'lmadi");
  const low = seen.battery !== null && seen.battery <= 20 ? t(`заряд ${seen.battery}%`, `quvvat ${seen.battery}%`) : null;
  if (seen.online) return dots(t("на связи", "aloqada"), low);
  const time = clock(seen.at);
  return dots(localDay(seen.at) === dayKey(new Date()) ? t(`связь была в ${time}`, `aloqa ${time} da edi`) : t(`связь была вчера в ${time}`, `aloqa kecha ${time} da edi`), low);
}
