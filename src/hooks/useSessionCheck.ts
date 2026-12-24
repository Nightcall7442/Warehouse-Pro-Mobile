import { useEffect } from "react";
import { AppState } from "react-native";
import { checkSession, useAuthStore } from "../store/auth";

const EVERY_MS = 10 * 60_000;

/** Вернулись в приложение — жив ли вход, та ли роль и имя, не пора ли продлить ключ. При запуске это делает hydrate. */
export function useSessionCheck() {
  const authed = useAuthStore(s => s.isAuthenticated);
  useEffect(() => {
    if (!authed) return;
    let last = Date.now();
    const sub = AppState.addEventListener("change", state => {
      if (state !== "active" || Date.now() - last < EVERY_MS) return;
      last = Date.now();
      void checkSession();
    });
    return () => sub.remove();
  }, [authed]);
}
