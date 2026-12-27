/**
 * Снимок, сделанный, пока Android выгружал приложение.
 *
 * Камера открывается поверх нас, и телефон с малой памятью закрывает
 * приложение, пока агент фотографирует. Снимок сделан, приложение запускается
 * заново — и о нём не знало: ни фото, ни отметки визита, ни анкеты нового
 * магазина. Поэтому перед камерой записываем, к чему она открыта, а при запуске
 * забираем снимок: отметка с ним уходит в очередь, а снимок отчёта и магазина —
 * в их черновики.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import type { NoOrderChoice } from "../api";
import { useVisitQueue } from "../store/visit-queue";
import { keepPhoto } from "./keep-photo";
import { reportFrom, type SavedReport } from "./report-draft";
import { EMPTY_SHOP, type ShopDraft } from "./shop-input";
import { loadUserDraft, saveUserDraft, shopDraftSlot, visitDraftSlot } from "./user-draft";
import { uuidv4 } from "./uuid";

const KEY = "visit_shot";
/** Дольше суток это уже не «только что»: визит давно закрыт или перенесён. */
const FRESH_MS = 24 * 60 * 60 * 1000;
/** А столько — «вышел из камеры и вернулся в приложение». */
const JUST_NOW_MS = 10 * 60 * 1000;

/** report — снимок к отчёту мерчандайзера: визит им не закрывается. */
interface VisitShot { ownerId: number; planId: number; choice?: NoOrderChoice; report?: boolean }
/** Фото магазина, которого ещё нет. */
interface ShopShot { ownerId: number; shop: true }
export type ShotFor = VisitShot | ShopShot;
/** К чему вернулся снимок. */
export type Recovered = "visit" | "report" | "shop";

export async function rememberShot(shot: ShotFor): Promise<void> {
  if (Platform.OS !== "android") return;
  try { await AsyncStorage.setItem(KEY, JSON.stringify({ ...shot, at: Date.now() })); } catch { /* останется как было раньше */ }
}

export async function forgetShot(): Promise<void> {
  if (Platform.OS !== "android") return;
  try { await AsyncStorage.removeItem(KEY); } catch { /* запись устареет сама */ }
}

/**
 * Файл, который камера записала сама.
 *
 * Ответ камеры Android отдаёт только живому приложению: закрыл его целиком — и
 * getPendingResultAsync пуст (проверено на Android 12 и 14). Но файл под снимок
 * заведён до камеры, и пишет в него она. Пустой — не сняли; старше открытой
 * камеры — от прошлого снимка.
 */
async function writtenByCamera(since: number): Promise<string | undefined> {
  const dir = `${FileSystem.cacheDirectory}ImagePicker/`;
  try {
    const files = await Promise.all((await FileSystem.readDirectoryAsync(dir)).map(name => FileSystem.getInfoAsync(dir + name)));
    const made = files.flatMap(file => (file.exists && file.size > 0 && file.modificationTime * 1000 > since ? [file] : []));
    return made.sort((a, b) => b.modificationTime - a.modificationTime)[0]?.uri;
  } catch { return undefined; }
}

/** Снимок один, а спрашивают двое — запуск (hooks/useLastPlace) и AutoSync: пока ищем, ответ у них общий. */
let looking: Promise<Recovered | null> | null = null;

/** Вернуть потерянный снимок туда, откуда его делали. Чужой не трогает: телефон мог сменить хозяина. */
export function recoverShot(userId: number): Promise<Recovered | null> {
  return (looking ??= lookFor(userId).finally(() => { looking = null; }));
}

async function lookFor(userId: number): Promise<Recovered | null> {
  if (Platform.OS !== "android") return null;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const shot = JSON.parse(raw) as ShotFor & { at: number };
    if (shot.ownerId !== userId) return null;
    await AsyncStorage.removeItem(KEY);
    const ago = Date.now() - shot.at;
    if (ago > FRESH_MS) return null;
    const result = await ImagePicker.getPendingResultAsync();
    const uri = result && "assets" in result ? result.assets?.[0]?.uri : await writtenByCamera(shot.at);
    if ("shop" in shot) {
      const slot = shopDraftSlot(shot.ownerId);
      const draft = await loadUserDraft<ShopDraft>(slot);
      // Снимать передумал, а приложения за камерой уже нет: анкету он набирал только что — в неё и вернётся.
      if (!uri) return draft && ago < JUST_NOW_MS ? "shop" : null;
      return (await saveUserDraft(slot, { ...(draft ?? { form: EMPTY_SHOP, point: null, key: uuidv4() }), photo: { uri: await keepPhoto(uri, "shop") } })) ? "shop" : null;
    }
    if (!uri) return null;
    if (shot.report) {
      const slot = visitDraftSlot(shot.ownerId, String(shot.planId));
      const draft = reportFrom((await loadUserDraft<SavedReport>(slot)) ?? {});
      return (await saveUserDraft(slot, { ...draft, photos: [...draft.photos, { uri: await keepPhoto(uri, "report") }] })) ? "report" : null;
    }
    return (await useVisitQueue.getState().add({ planId: shot.planId, status: "visited", photoUri: uri, noOrder: shot.choice, ownerId: shot.ownerId })) ? "visit" : null;
  } catch { return null; }
}
