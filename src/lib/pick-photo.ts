import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { tt } from "../i18n";
import { notify } from "../store/toast";

const OPTIONS: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, aspect: [4, 3], quality: 0.6 };

const uriOf = (res: ImagePicker.ImagePickerResult): string | null => (res.canceled ? null : res.assets[0]?.uri ?? null);

async function shoot(): Promise<string | null> {
  const cam = await ImagePicker.requestCameraPermissionsAsync();
  if (cam.granted) return uriOf(await ImagePicker.launchCameraAsync(OPTIONS));
  notify.error(tt("Нет доступа к камере", "Kameraga ruxsat yo'q"));
  return null;
}

/** Галерея открывается системным окном выбора — доступ ко всем снимкам телефона для этого не нужен и не спрашивается. */
const choose = async (): Promise<string | null> => uriOf(await ImagePicker.launchImageLibraryAsync(OPTIONS));

/**
 * Снимок с камеры или из галереи. Камера первой: фото магазина снимают, стоя у
 * него, и в галерее его ещё нет. onPhoto получает адрес файла на телефоне.
 */
export function askPhoto(title: string, onPhoto: (uri: string) => void): void {
  const by = (take: () => Promise<string | null>) => () => {
    take().then(uri => { if (uri) onPhoto(uri); }, () => notify.error(tt("Телефон не открыл камеру. Попробуйте ещё раз.", "Telefon kamerani ochmadi. Qayta urinib ko'ring.")));
  };
  Alert.alert(title, undefined, [
    { text: tt("Сделать фото", "Rasmga olish"), onPress: by(shoot) },
    { text: tt("Выбрать из галереи", "Galereyadan tanlash"), onPress: by(choose) },
    { text: tt("Отмена", "Bekor"), style: "cancel" },
  ]);
}
