import * as ImagePicker from "expo-image-picker";
import { tt } from "../i18n";
import { notify } from "../store/toast";
import { ask } from "./ask";
import { openAppSettings } from "./outside";

/** Карточку магазина и лицо кадрируют; у снимка-доказательства полка нужна целиком. */
const CROP = { allowsEditing: true, aspect: [4, 3] as [number, number] };

interface Pick { crop?: boolean }

const urisOf = (res: ImagePicker.ImagePickerResult): string[] => (res.canceled ? [] : res.assets.flatMap(a => (a.uri ? [a.uri] : [])));

/** Можно ли включить камеру. Нельзя — говорит об этом и ведёт в настройки: сам телефон второй раз не спросит. */
export async function allowCamera(): Promise<boolean> {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  if (granted) return true;
  ask(tt("Нет доступа", "Ruxsat yo'q"), tt("Разрешите доступ к камере в настройках", "Sozlamalarda kameraga ruxsat bering"), [
    { text: tt("Отмена", "Bekor"), style: "cancel" },
    { text: tt("Настройки", "Sozlamalar"), onPress: openAppSettings },
  ]);
  return false;
}

/** Снимок с камеры; null — передумал, не разрешил или камера не открылась. */
export async function takePhoto({ crop }: Pick = {}): Promise<string | null> {
  try {
    if (!(await allowCamera())) return null;
    return urisOf(await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7, ...(crop ? CROP : {}) }))[0] ?? null;
  } catch {
    notify.error(tt("Камера не открылась. Попробуйте ещё раз.", "Kamera ochilmadi. Qayta urinib ko'ring."));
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
 */
export function askPhoto(title: string, onPhoto: (uri: string) => void): void {
  ask(title, undefined, [
    { text: tt("Сделать фото", "Rasmga olish"), icon: "camera", onPress: () => { void takePhoto({ crop: true }).then(uri => { if (uri) onPhoto(uri); }); } },
    { text: tt("Выбрать из галереи", "Galereyadan tanlash"), icon: "image", onPress: () => { void choosePhotos({ crop: true }).then(([uri]) => { if (uri) onPhoto(uri); }); } },
    { text: tt("Отмена", "Bekor"), style: "cancel" },
  ]);
}
