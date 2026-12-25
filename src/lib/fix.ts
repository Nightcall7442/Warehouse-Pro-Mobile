/**
 * Где телефон сейчас — одним вопросом для всех экранов.
 *
 * Место на Android программа узнаёт через службу Google. В телефонах Huawei
 * последних лет её нет, и не работало ничего: ни отметка визита, ни точка
 * магазина, а сказано было «выйдите наружу». Там тот же вопрос задаётся
 * браузерному движку телефона — у него к спутникам свой путь
 * (components/gps/EngineLocator). Ответит он, только пока программа открыта.
 */
import { Platform } from "react-native";
import * as Location from "expo-location";
import { create } from "zustand";

export interface Fix { coords: { latitude: number; longitude: number; accuracy: number | null }; timestamp: number; mocked?: boolean }

/** «API: LocationServices.API is not available on this device… SERVICE_MISSING» — так Android говорит, что служб Google нет. */
const saysNoGoogle = (e: unknown) => /not available on this device|SERVICE_(MISSING|INVALID|DISABLED)/i.test(String(e));

let googleless = false;
let asked = false;
/** Уже выяснено, что служб Google здесь нет. */
export const knownGoogleless = () => googleless;

/** Разрешено только примерное место: до двух километров в сторону. На карту и к визиту сервер такую точку не берёт. */
export const isRough = (allowed: Location.LocationPermissionResponse) => allowed.android?.accuracy === "coarse" || allowed.ios?.accuracy === "reduced";

/** null — не нашлось за отведённое время. */
async function inTime<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

/** Вопрос движку; отвечает EngineLocator из корня приложения. */
export interface EngineAsk { id: number; waitMs: number; done: (fix: Fix | null) => void }
export const useEngineAsk = create<{ ask: EngineAsk | null }>(() => ({ ask: null }));
let asking: Promise<Fix | null> | null = null;

function askEngine(waitMs: number): Promise<Fix | null> {
  // Один вопрос на всех: спросивший вторым получит тот же ответ.
  return (asking ??= inTime(new Promise<Fix | null>(done => { useEngineAsk.setState({ ask: { id: Date.now(), waitMs, done } }); }), waitMs)
    .finally(() => { asking = null; useEngineAsk.setState({ ask: null }); }));
}

/** Нынешнее место; null — не нашлось. */
export async function currentFix(options: Location.LocationOptions, waitMs: number): Promise<Fix | null> {
  if (!googleless) {
    try {
      return await inTime(Location.getCurrentPositionAsync(options), waitMs);
    } catch (e) {
      if (Platform.OS !== "android" || !saysNoGoogle(e)) return null;
      googleless = true;
    }
  }
  return askEngine(waitMs);
}

/**
 * Не выяснится ли сейчас, что служб Google здесь нет. Фоновая съёмка об этом
 * молчит: включилась — и ни одной точки. Спрашивается один раз за запуск.
 */
export async function discoverGoogleless(): Promise<boolean> {
  if (Platform.OS !== "android" || googleless || asked) return false;
  asked = true;
  try { await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low, mayShowUserSettingsDialog: false }); }
  catch (e) { googleless = saysNoGoogle(e); }
  return googleless;
}
