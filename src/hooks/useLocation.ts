import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking } from "react-native";
import * as Location from "expo-location";
import { currentFix, knownGoogleless, type Fix } from "../lib/fix";
import { tt } from "../i18n";

export interface LocationCoords {
  latitude: number;
  longitude: number;
  accuracy: number;
}

interface UseLocationOptions {
  enabled?: boolean;
  accuracy?: Location.Accuracy;
  /**
   * false — само разрешение не спрашивает, берёт место, только если уже можно.
   * Для экранов, где место лишь помогает: системное окно поверх плана дня
   * читается как сбой. По нажатию (refresh) спросит всё равно.
   */
  ask?: boolean;
}

interface UseLocationResult {
  location: LocationCoords | null;
  error: string | null;
  loading: boolean;
  /** Не разрешено — в отличие от «не нашлось»: просить надо другое. */
  denied: boolean;
  /** Геолокация выключена в самом телефоне. */
  off: boolean;
  /** По просьбе человека: спросит разрешение ещё раз, а когда система уже не спрашивает — откроет настройки. */
  refresh: () => Promise<LocationCoords | null>;
  /** Перечитать, если место определено раньше, чем ageMs назад; свежее не трогает. */
  refreshIfOlder: (ageMs: number) => Promise<void>;
}

const WAIT_MS = 15_000;
/** Хуже этого — не «рядом»: по вышкам за городом выходит километр-другой. */
const ROUGH_M = 500;
/** Недавнее место система отдаёт сразу; годится, чтобы список «рядом» не ждал спутников. */
const RECENT = { maxAge: 10 * 60 * 1000, requiredAccuracy: ROUGH_M };
/** Сдвиг меньше этого — та же улица: порядок магазинов от него не меняется, а список дёрнулся бы. */
const SAME_PLACE_KM = 0.05;

/** Разрешения нет: это не поломка, и повторять молча бесполезно. */
class Denied extends Error {
  constructor(readonly final: boolean) { super("denied"); }
}
/** Выключено в самом телефоне: ждать ответа неоткуда. */
class Off extends Error {}

const coordsOf = (pos: Fix): LocationCoords =>
  ({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy ?? 999 });

async function whereAmI(accuracy: Location.Accuracy, ask: boolean, asked: boolean, onRecent: (at: LocationCoords) => void): Promise<LocationCoords> {
  let allowed = await Location.getForegroundPermissionsAsync();
  // Отказал однажды — сами больше не спрашиваем, только по его нажатию.
  if ((ask && allowed.status === "undetermined") || (asked && allowed.status !== "granted" && allowed.canAskAgain)) allowed = await Location.requestForegroundPermissionsAsync();
  if (allowed.status !== "granted") throw new Denied(allowed.canAskAgain === false);
  const recent = await Location.getLastKnownPositionAsync(RECENT).catch(() => null);
  if (recent) onRecent(coordsOf(recent));
  const now = await Location.getProviderStatusAsync().catch(() => null);
  if (!asked && !recent && now?.locationServicesEnabled === false) throw new Off();
  // Чего не хватает, включает окно Google. Только по его нажатию: само оно
  // вставало поверх «Магазинов» при каждом заходе, и отказ ничего не менял.
  const quick = !asked && now?.networkAvailable === false ? null : await currentFix({ accuracy, mayShowUserSettingsDialog: asked }, WAIT_MS);
  if (quick && (quick.coords.accuracy ?? 0) <= ROUGH_M) return coordsOf(quick);
  // Под крышей спутников нет, а где был минуту назад — известно: это лучше, чем «не определить».
  if (!quick && recent) return coordsOf(recent);
  // Вышки и Wi-Fi не ответили или ошиблись на километр — спросить спутники.
  if (quick) onRecent(coordsOf(quick));
  const at = (knownGoogleless() ? null : await currentFix({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false }, WAIT_MS)) ?? quick;
  if (!at) throw new Error("no fix");
  return coordsOf(at);
}

/**
 * Где я. Определяется при открытии экрана и по просьбе.
 *
 * Прежнее место не пропадает, пока ищется новое: список «рядом» не мигает и
 * не пустеет от одной неудачной попытки под крышей.
 */
export function useLocation(options: UseLocationOptions = {}): UseLocationResult {
  const { enabled = true, accuracy = Location.Accuracy.Balanced, ask = true } = options;
  const [location, setLocation] = useState<LocationCoords | null>(null);
  const [problem, setProblem] = useState<"denied" | "off" | "lost" | null>(null);
  const [loading, setLoading] = useState(enabled);
  const alive = useRef(true);
  const running = useRef<Promise<LocationCoords | null> | null>(null);
  const foundAt = useRef(0);

  const find = useCallback(async (asked = false): Promise<LocationCoords | null> => {
    if (!enabled) return null;
    // Поиск уже идёт — дождаться его: на кнопку «ближайшие», нажатую сразу по
    // открытии экрана, отвечали «не нашли», не дослушав первый поиск.
    while (running.current) {
      const at = await running.current;
      if (at || !asked) return at;
    }
    const put = (at: LocationCoords) => {
      if (!alive.current) return;
      setLocation(was => (was && getDistanceKm(was.latitude, was.longitude, at.latitude, at.longitude) < SAME_PLACE_KM ? was : at));
    };
    const search = async () => {
      try {
        const at = await whereAmI(accuracy, ask, asked, put);
        put(at);
        foundAt.current = Date.now();
        if (alive.current) setProblem(null);
        return at;
      } catch (e) {
        const off = e instanceof Off || (!(e instanceof Denied) && !(await Location.hasServicesEnabledAsync().catch(() => true)));
        if (!alive.current) return null;
        setProblem(e instanceof Denied ? "denied" : off ? "off" : "lost");
        if (asked && e instanceof Denied && e.final) Linking.openSettings?.().catch(() => {});
        return null;
      } finally {
        running.current = null;
        if (alive.current) setLoading(false);
      }
    };
    running.current = search();
    return running.current;
  }, [enabled, accuracy, ask]);

  const refresh = useCallback(async () => {
    if (enabled) setLoading(true);
    return find(true);
  }, [enabled, find]);

  const refreshIfOlder = useCallback(async (ageMs: number) => {
    if (foundAt.current > 0 && Date.now() - foundAt.current > ageMs) await find();
  }, [find]);

  useEffect(() => {
    alive.current = true;
    // Первый поиск: «ищем» стоит с самого начала, поэтому сразу здесь ничего не меняется.
    const start = async () => { await find(); };
    void start();
    // Вернулся из настроек, где только что разрешил, — найдётся само, без второго нажатия.
    const sub = AppState.addEventListener("change", state => { if (state === "active" && foundAt.current === 0) void find(); });
    return () => { alive.current = false; sub.remove(); };
  }, [find]);

  const error = problem === "denied" ? tt("Геолокация не разрешена", "Joylashuvga ruxsat berilmagan")
    : problem === "off" ? tt("Геолокация в телефоне выключена", "Telefonda geolokatsiya o'chirilgan")
    : problem === "lost" ? tt("Не удалось понять, где вы", "Joylashuv aniqlanmadi") : null;
  return { location, error, denied: problem === "denied", off: problem === "off", loading, refresh, refreshIfOlder };
}

/**
 * Haversine formula — distance between two points in km
 */
export function getDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Estimated travel time (30 km/h city average)
 */
export function getEstimatedTime(distanceKm: number): string {
  const minutes = Math.round((distanceKm / 30) * 60);
  if (minutes < 1) return tt("< 1 мин", "< 1 daq");
  if (minutes < 60) return tt(`${minutes} мин`, `${minutes} daq`);
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return tt(`${hours} ч ${mins} мин`, `${hours} soat ${mins} daq`);
}
