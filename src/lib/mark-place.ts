import * as Location from "expo-location";

/*
  Где телефон курьера сейчас — для отметок доставки.

  ── Зачем ───────────────────────────────────────────────────────────────────

  Строка журнала попыток хранит точку отметки («Доставлено», «Не
  доставлено», «Перенести», полное оформление), и по ней доска развоза
  ставит отметку на карту, а карточка заказа даёт ссылку «Где отмечено».
  Телефон её не слал: точки уходили только фоновым сбором, отдельно от
  отметок.

  ── Как ─────────────────────────────────────────────────────────────────────

  Последняя известная системе точка, не старше MARK_FIX_MAX_AGE_MS: свежую
  GPS ищет секундами, а отметка у двери магазина ждать не должна. Фоновый
  сбор курьера держит эту точку свежей. Старая показала бы отметку там, где
  курьер был полчаса назад, — тогда без точки.

  Разрешение НЕ запрашивается — только читается: системное окно поверх
  «Доставлено» выглядит как сбой. Согласие берут на вкладке «GPS».

  Ничего не бросает: отметка важнее точки.
*/

/** Точка старше этого для отметки не годится. */
export const MARK_FIX_MAX_AGE_MS = 5 * 60_000;
/** Дольше не ждём: отметка уже нажата. */
const MARK_FIX_WAIT_MS = 1_500;

export interface MarkPlace { lat?: string; lng?: string }

export async function markPlace(): Promise<MarkPlace> {
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== "granted") return {};
    const pos = await Promise.race([
      Location.getLastKnownPositionAsync({ maxAge: MARK_FIX_MAX_AGE_MS }),
      new Promise<null>(resolve => setTimeout(() => resolve(null), MARK_FIX_WAIT_MS)),
    ]);
    if (!pos) return {};
    // Система могла отдать точку старше, чем просили (так бывает на Android).
    if (typeof pos.timestamp === "number" && Date.now() - pos.timestamp > MARK_FIX_MAX_AGE_MS) return {};
    const { latitude, longitude } = pos.coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return {};
    return { lat: latitude.toFixed(8), lng: longitude.toFixed(8) };
  } catch {
    return {};
  }
}
