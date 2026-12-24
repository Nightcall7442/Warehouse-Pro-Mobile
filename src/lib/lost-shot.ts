/**
 * Снимок, сделанный, пока Android выгружал приложение.
 *
 * Камера открывается поверх нас, и телефон с малой памятью закрывает
 * приложение, пока агент фотографирует. Снимок сделан, приложение запускается
 * заново — и о нём не знало: ни фото, ни отметки визита. Поэтому перед камерой
 * записываем, к какому визиту она открыта, а при запуске забираем снимок у
 * системы: отметка с ним уходит в очередь, а снимок отчёта — в его черновик.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import type { NoOrderChoice } from "../api";
import { useVisitQueue } from "../store/visit-queue";
import { keepPhoto } from "./keep-photo";
import { reportFrom, type SavedReport } from "./report-draft";
import { loadUserDraft, saveUserDraft, visitDraftSlot } from "./user-draft";

const KEY = "visit_shot";
/** Дольше суток это уже не «только что»: визит давно закрыт или перенесён. */
const FRESH_MS = 24 * 60 * 60 * 1000;

/** report — снимок к отчёту мерчандайзера: визит им не закрывается. */
export interface ShotFor { planId: number; ownerId: number; choice?: NoOrderChoice; report?: boolean }

export async function rememberShot(shot: ShotFor): Promise<void> {
  if (Platform.OS !== "android") return;
  try { await AsyncStorage.setItem(KEY, JSON.stringify({ ...shot, at: Date.now() })); } catch { /* останется как было раньше */ }
}

export async function forgetShot(): Promise<void> {
  if (Platform.OS !== "android") return;
  try { await AsyncStorage.removeItem(KEY); } catch { /* запись устареет сама */ }
}

/** Вернуть потерянный снимок в очередь. Чужой не трогает: телефон мог сменить хозяина. */
export async function recoverShot(userId: number): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return false;
    const shot = JSON.parse(raw) as ShotFor & { at: number };
    if (shot.ownerId !== userId) return false;
    await AsyncStorage.removeItem(KEY);
    if (Date.now() - shot.at > FRESH_MS) return false;
    const result = await ImagePicker.getPendingResultAsync();
    const uri = result && "assets" in result && !result.canceled ? result.assets?.[0]?.uri : undefined;
    if (!uri) return false;
    if (shot.report) {
      const slot = visitDraftSlot(shot.ownerId, String(shot.planId));
      const draft = reportFrom((await loadUserDraft<SavedReport>(slot)) ?? {});
      return await saveUserDraft(slot, { ...draft, photos: [...draft.photos, { uri: await keepPhoto(uri, "report") }] });
    }
    return await useVisitQueue.getState().add({ planId: shot.planId, status: "visited", photoUri: uri, noOrder: shot.choice, ownerId: shot.ownerId });
  } catch { return false; }
}
