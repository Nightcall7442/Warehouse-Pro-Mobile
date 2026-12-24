import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as LocalAuthentication from "expo-local-authentication";
import { SecureStore } from "../storage";
import { useLockStore } from "../store/lock";

const IDLE_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Когда приложение свернули. На диске, а не в памяти: Android закрывает
 * свёрнутое приложение сам, и после этого простой считался с нуля.
 */
const BACKGROUNDED_AT_KEY = "auto_lock_backgrounded_at";

/** Тот же ключ, которым useBiometricAuth помечает включённую пользователем биометрию. */
const BIOMETRIC_ENABLED_KEY = "biometric_enabled";

/**
 * Готово ли устройство подтвердить личность прямо сейчас.
 *
 * Три условия, и все обязательны. Раньше проверялось только наличие датчика, с
 * расчётом на то, что authenticateAsync сам откатится к PIN устройства. На
 * телефоне без зарегистрированного отпечатка И без PIN — обычное дело для
 * рабочего аппарата, который передают по смене, — откатываться оказывалось не
 * на что: вызов немедленно возвращал success:false, а прежний код на этом
 * месте вызывал logout(). То есть агента выбрасывало из аккаунта при каждом
 * возвращении в приложение.
 *
 * Проверяется и то, включил ли биометрию сам пользователь: экран профиля
 * предлагает её как настройку, а блокировка раньше работала независимо от
 * этого выбора.
 */
async function lockAvailable(): Promise<boolean> {
  try {
    const enabled = await SecureStore.getItemAsync(BIOMETRIC_ENABLED_KEY);
    if (enabled !== "true") return false;
    const [hasHardware, isEnrolled] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
    ]);
    return hasHardware && isEnrolled;
  } catch {
    // Не смогли выяснить — значит блокировать нечем. Запирать дверь, ключа от
    // которой нет, хуже, чем не запирать.
    return false;
  }
}

/** Приложение свернули. */
export async function noteLeft(): Promise<void> {
  await AsyncStorage.setItem(BACKGROUNDED_AT_KEY, String(Date.now())).catch(() => {});
}

/**
 * Запереть, если приложения не касались дольше пяти минут, — при возвращении и
 * при запуске: телефон закрывал свёрнутое приложение сам, и открывший его
 * заново входил без отпечатка, сколько бы часов ни прошло.
 */
export async function lockIfIdle(): Promise<void> {
  // Разбудила система, человека рядом нет: решим, когда он вернётся.
  if (AppState.currentState === "background") return;
  const stored = await AsyncStorage.getItem(BACKGROUNDED_AT_KEY).catch(() => null);
  if (!stored) return;
  await AsyncStorage.removeItem(BACKGROUNDED_AT_KEY).catch(() => {});
  if (Date.now() - Number(stored) < IDLE_TIMEOUT_MS) return;
  if (await lockAvailable()) useLockStore.getState().lock();
}
