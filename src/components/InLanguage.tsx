/**
 * Сменили язык — уже открытые вкладки собираются заново.
 *
 * Суммы, статусы и слова вроде «рядом с вами» берут язык сами, а React Compiler
 * помнит их по данным: заказы не поменялись — и на вкладке, открытой до смены,
 * русские слова стояли до перезапуска приложения.
 */
import { Fragment, type ReactElement } from "react";
import { useLang } from "../i18n";

export function InLanguage({ screen, children }: { screen: string; children: ReactElement }) {
  const lang = useLang();
  // Профиль не трогаем: язык меняют в нём, и страница прыгнула бы в начало.
  return <Fragment key={screen === "profile" ? screen : lang}>{children}</Fragment>;
}
