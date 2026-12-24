import { router } from "expo-router";

/**
 * Открыть место приложения по его адресу.
 *
 * Вкладку — возвратом к ней: push и navigate со страницы, открытой поверх
 * вкладок, кладут сверху ВТОРОЙ набор вкладок со всеми экранами, и «назад»
 * ведёт в прежний.
 */
export function openPlace(to: string): void {
  if (!to.startsWith("/(tabs)/")) router.push(to);
  else if (router.canDismiss()) router.dismissTo(to);
  else router.navigate(to);
}
