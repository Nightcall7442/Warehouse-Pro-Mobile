import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useCameraPermissions } from "expo-camera";
import { openAppSettings } from "../lib/outside";

/** ask — можно спросить; blocked — телефон больше не спросит, дорога только через настройки. */
export type CameraState = "unknown" | "open" | "ask" | "blocked";

/** Доступ к камере для экрана, который без неё не работает. */
export function useCameraAccess(): { state: CameraState; allow: () => void } {
  const [permission, request, read] = useCameraPermissions();
  const asked = useRef(false);
  const fresh = permission?.status === "undetermined";

  // Сюда пришли сканировать — спрашиваем сразу, без лишней кнопки, но один раз.
  useEffect(() => {
    if (!fresh || asked.current) return;
    asked.current = true;
    void request().catch(() => {});
  }, [fresh, request]);

  // Из настроек телефона возвращаются уже с разрешением; сам хук этого не узнаёт.
  useEffect(() => {
    const sub = AppState.addEventListener("change", next => { if (next === "active") void read().catch(() => {}); });
    return () => sub.remove();
  }, [read]);

  const state: CameraState = !permission ? "unknown" : permission.granted ? "open" : permission.canAskAgain ? "ask" : "blocked";
  return { state, allow: state === "blocked" ? openAppSettings : () => { void request().catch(() => {}); } };
}
