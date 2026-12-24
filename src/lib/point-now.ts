import * as Location from "expo-location";
import { batteryPercent } from "./battery";
import type { PendingPoint } from "./track-points";

/** Почему места нет: не разрешено, выключено в самом телефоне или просто не нашлось. */
export type NoPoint = "permission" | "service" | "lost";

/** Под крышей спутников нет. Где был минуту-другую назад — почти наверняка здесь же; раньше — уже другой магазин. */
const RECENT = { maxAge: 3 * 60_000, requiredAccuracy: 200 };

/**
 * Где телефон прямо сейчас.
 *
 * ask — спросить разрешение и предложить включить геолокацию. Только по кнопке:
 * системное окно, которого никто не ждал, выглядит как сбой.
 * recent — сойдёт ли место минутной давности, если нынешнее не нашлось.
 */
export async function pointNow({ ask, waitMs, recent = true }: { ask: boolean; waitMs: number; recent?: boolean }): Promise<PendingPoint | NoPoint> {
  let { status } = await Location.getForegroundPermissionsAsync();
  if (ask && status !== "granted") ({ status } = await Location.requestForegroundPermissionsAsync());
  if (status !== "granted") return "permission";

  let timer: ReturnType<typeof setTimeout> | undefined;
  const [fresh, batteryLevel] = await Promise.all([
    Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: ask }),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), waitMs); }),
    ]).catch(() => null),
    batteryPercent(),
  ]);
  clearTimeout(timer);
  const pos = fresh ?? (recent ? await Location.getLastKnownPositionAsync(RECENT).catch(() => null) : null);
  if (!pos) return (await Location.hasServicesEnabledAsync().catch(() => true)) ? "lost" : "service";
  return {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    accuracy: pos.coords.accuracy ?? 999,
    batteryLevel,
    // Время самой точки: недавнее место — недавнее, а не «сейчас».
    recordedAt: new Date(pos.timestamp || Date.now()).toISOString(),
    mocked: pos.mocked === true,
  };
}
