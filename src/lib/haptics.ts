/**
 * Отклик в руку — один на всё приложение.
 *
 * ── Почему не impactAsync везде ─────────────────────────────────────────────
 *
 * На Android он крутит мотор по собственному рисунку: на телефоне с дешёвым
 * мотором это слышное «бзз» на каждую кнопку, и выключить его человек не
 * может — настройку «виброотклик при касании» такой вызов не спрашивает.
 * performAndroidHapticsAsync просит щелчок у самой оболочки: такой же
 * короткий, как у системных кнопок, и молчит, если человек отклик выключил.
 *
 * «Подтверждение» и «отказ» система знает с Android 11; старше — обычный
 * щелчок и долгое нажатие.
 */
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";

export type HapticKind = "light" | "medium" | "heavy" | "selection" | "success" | "error" | "none";

/** Отклик — украшение: телефон без мотора не повод показать человеку ошибку. */
const quiet = () => {};

function onAndroid(kind: Exclude<HapticKind, "none">) {
  const A = Haptics.AndroidHaptics;
  const modern = Number(Platform.Version) >= 30;
  switch (kind) {
    case "selection": return A.Clock_Tick;
    case "medium":    return A.Context_Click;
    case "heavy":     return A.Long_Press;
    case "success":   return modern ? A.Confirm : A.Virtual_Key;
    case "error":     return modern ? A.Reject : A.Long_Press;
    default:          return A.Virtual_Key;
  }
}

export function haptic(kind: HapticKind): void {
  if (kind === "none") return;
  if (Platform.OS === "android") {
    Haptics.performAndroidHapticsAsync(onAndroid(kind)).catch(quiet);
    return;
  }
  if (Platform.OS !== "ios") return;
  const style = Haptics.ImpactFeedbackStyle;
  const type = Haptics.NotificationFeedbackType;
  const call =
    kind === "selection" ? Haptics.selectionAsync()
    : kind === "success" ? Haptics.notificationAsync(type.Success)
    : kind === "error" ? Haptics.notificationAsync(type.Error)
    : Haptics.impactAsync(kind === "heavy" ? style.Heavy : kind === "medium" ? style.Medium : style.Light);
  call.catch(quiet);
}
