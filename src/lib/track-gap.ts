/**
 * Обрыв слежения: телефон закрыл программу в кармане, а человек ехал дальше.
 *
 * Xiaomi, Oppo, Vivo, Huawei и другие закрывают всё, что не на экране. Человек
 * об этом не знает, а у руководителя на карте дыра в полдня.
 *
 * Одно молчание — ещё не обрыв: телефон, лежащий на столе, засыпает и точек не
 * снимает. Обрыв — когда следующая точка уже в другом месте.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTrackStore, type TrackGap } from "../store/tracking";
import { dayKey } from "./dates";
import { kmBetween } from "./way";

/** С какого времени система должна снимать точки. Ключа нет — остановили мы сами. */
const SINCE_KEY = "gps_running_since";
const GAP_KEY = "gps_gap";

/** Стоящий отмечается раз в десять минут; двух пропусков подряд без причины не бывает. */
const SILENT_MS = 25 * 60_000;
/** Ближе — тот же квартал: дошёл до соседнего магазина, терять нечего. */
const GONE_M = 500;

export interface Spot { lat: number; lng: number; accuracy: number; at: string }

/** Съёмка пошла (true) или её остановили мы (false). */
export async function markRunning(on: boolean): Promise<void> {
  try {
    if (!on) await AsyncStorage.removeItem(SINCE_KEY);
    else if ((await AsyncStorage.getItem(SINCE_KEY)) == null) await AsyncStorage.setItem(SINCE_KEY, String(Date.now()));
  } catch { /* без пометки обрыв просто не заметим */ }
}

/** Сравнить новую точку с прошлой: не пропало ли слежение между ними. */
export async function noticeGap(ownerId: number, was: Spot | null, now: Spot): Promise<void> {
  if (!was) return;
  const from = Date.parse(was.at);
  const to = Date.parse(now.at);
  if (!(to - from >= SILENT_MS)) return;
  const metres = 1000 * kmBetween({ latitude: was.lat, longitude: was.lng }, { latitude: now.lat, longitude: now.lng });
  if (metres < Math.max(GONE_M, 2 * (was.accuracy + now.accuracy))) return;
  try {
    const since = Number(await AsyncStorage.getItem(SINCE_KEY));
    if (!since || since > from) return;
    const gap: TrackGap = { ownerId, from, to, km: Math.round(metres / 100) / 10 };
    useTrackStore.setState({ gap });
    await AsyncStorage.setItem(GAP_KEY, JSON.stringify(gap));
  } catch { /* не записалось — скажем хотя бы сейчас */ }
}

/** Сегодняшний обрыв этого человека. Вчерашний чинить поздно. */
export async function readGap(ownerId: number): Promise<TrackGap | null> {
  try {
    const gap = JSON.parse((await AsyncStorage.getItem(GAP_KEY)) ?? "null") as TrackGap | null;
    return gap?.ownerId === ownerId && dayKey(new Date(gap.to)) === dayKey(new Date()) ? gap : null;
  } catch {
    return null;
  }
}

/** Человек сделал, что просили. */
export function forgetGap(): void {
  useTrackStore.setState({ gap: null });
  AsyncStorage.removeItem(GAP_KEY).catch(() => {});
}
