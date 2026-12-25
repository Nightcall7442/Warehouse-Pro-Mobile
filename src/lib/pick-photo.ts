import * as ImagePicker from "expo-image-picker";
import { tt } from "../i18n";
import { notify } from "../store/toast";
import { ask } from "./ask";
import { forgetShot, rememberShot, type ShotFor } from "./lost-shot";
import { openAppSettings } from "./outside";

/** Карточку магазина и лицо кадрируют; у снимка-доказательства полка нужна целиком. */
const CROP = { allowsEditing: true, aspect: [4, 3] as [number, number] };

interface Pick { crop?: boolean }

const urisOf = (res: ImagePicker.ImagePickerResult): string[] => (res.canceled ? [] : res.assets.flatMap(a => (a.uri ? [a.uri] : [])));

/** Можно ли включить камеру. Нельзя — говорит об этом и ведёт в настройки: сам телефон второй раз не спросит. */
export async function allowCamera(): Promise<boolean> {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  if (!granted) leadToSettings(tt("Разрешите доступ к камере в настройках", "Sozlamalarda kameraga ruxsat bering"));
  return granted;
}

function leadToSettings(what: string): void {
  ask(tt("Нет доступа", "Ruxsat yo'q"), what, [
    { text: tt("Отмена", "Bekor"), style: "cancel" },
    { text: tt("Настройки", "Sozlamalar"), onPress: openAppSettings },
  ]);
}

/** Снимок с камеры; null — передумал, не разрешил или камера не открылась. */
export async function takePhoto({ crop }: Pick = {}): Promise<string | null> {
  try {
    if (!(await allowCamera())) return null;
    return urisOf(await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7, ...(crop ? CROP : {}) }))[0] ?? null;
  } catch (e) {
    // Android 7–9 просит ещё и доступ к памяти: без него снимок некуда записать,
    // и «попробуйте ещё раз» не помогло бы никогда.
    if ((e as { code?: string }).code === "ERR_USER_REJECTED_PERMISSIONS") leadToSettings(tt("Разрешите доступ к файлам и фото в настройках: без него этот телефон не сохранит снимок", "Sozlamalarda fayl va rasmlarga ruxsat bering: busiz bu telefon rasmni saqlay olmaydi"));
    else notify.error(tt("Камера не открылась. Попробуйте ещё раз.", "Kamera ochilmadi. Qayta urinib ko'ring."));
    return null;
  }
}

/** Из галереи. Открывается системное окно выбора — доступ ко всем снимкам телефона для него не нужен и не спрашивается. */
export async function choosePhotos({ crop, limit = 1 }: Pick & { limit?: number } = {}): Promise<string[]> {
  try {
    const many = limit > 1 ? { allowsMultipleSelection: true, selectionLimit: limit } : {};
    // Телефоны постарше предела не слушаются и отдают всё отмеченное.
    return urisOf(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7, ...many, ...(crop ? CROP : {}) })).slice(0, limit);
  } catch {
    notify.error(tt("Галерея не открылась. Попробуйте ещё раз.", "Galereya ochilmadi. Qayta urinib ko'ring."));
    return [];
  }
}

/**
 * Снимок с камеры или из галереи. Камера первой: фото магазина снимают, стоя у
 * него, и в галерее его ещё нет. onPhoto получает адрес файла на телефоне.
 *
 * shot — куда вернуть снимок, если телефон закроет приложение, пока снимают.
 */
export function askPhoto(title: string, onPhoto: (uri: string) => void, shot?: ShotFor): void {
  const from = async (pick: () => Promise<string | null | undefined>) => {
    if (shot) await rememberShot(shot);
    const uri = await pick();
    if (shot) await forgetShot();
    if (uri) onPhoto(uri);
  };
  ask(title, undefined, [
    { text: tt("Сделать фото", "Rasmga olish"), icon: "camera", onPress: () => { void from(() => takePhoto({ crop: true })); } },
    { text: tt("Выбрать из галереи", "Galereyadan tanlash"), icon: "image", onPress: () => { void from(async () => (await choosePhotos({ crop: true }))[0]); } },
    { text: tt("Отмена", "Bekor"), style: "cancel" },
  ]);
}
