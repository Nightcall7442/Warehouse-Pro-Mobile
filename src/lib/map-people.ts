/*
  Кто на карте супервайзера: агент, мерчандайзер или курьер.

  Курьеры теперь тоже шлют координаты (agent.saveLocation), и сервер отдаёт
  роль точки (agent.getLocations → role). На карте все были «Агент #id»
  одинаковыми кружками: курьер у магазина читался как агент с визитом, и
  супервайзер звонил не тому. Курьер — квадратной меткой своего цвета и со
  словом «курьер» в подписи; в списке — тем же словом.
*/

type T = (ru: string, uz: string) => string;

interface Point {
  agentId: number;
  agentName?: string | null;
  role?: string | null;
}

export function isCourierPoint(p: { role?: string | null }): boolean {
  return p.role === "courier";
}

/** Имя человека: из профиля, иначе «Агент #12» или «Курьер #12». */
export function personName(p: Point, t: T): string {
  if (p.agentName) return p.agentName;
  return isCourierPoint(p) ? t(`Курьер #${p.agentId}`, `Kuryer #${p.agentId}`) : t(`Агент #${p.agentId}`, `Agent #${p.agentId}`);
}

/** Подпись метки на карте: курьер с именем — «Имя · курьер». */
export function markerLabel(p: Point, t: T): string {
  const name = personName(p, t);
  return isCourierPoint(p) && p.agentName ? name + " · " + t("курьер", "kuryer") : name;
}
