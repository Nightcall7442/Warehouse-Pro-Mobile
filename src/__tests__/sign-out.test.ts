/**
 * Выход говорит о неотправленном, а не спрашивает «Вы уверены?».
 *
 * Нарочные поломки: считать отвергнутое ждущим — падает «сервер не принял»;
 * спрашивать одинаково — «ждёт отправки».
 */
const mockUnsent = { orders: 0, actions: 0, visits: 0, shops: 0, sales: 0, total: 0, refused: 0 };
jest.mock("../lib/unsent", () => ({ ...jest.requireActual("../lib/unsent"), unsentNow: () => mockUnsent }));

import { Alert } from "react-native";
import { readFileSync } from "node:fs";
import { useLangStore } from "../i18n";
import { confirmSignOut } from "../lib/sign-out";

const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const out = jest.fn();
type Button = { text: string; style?: string; onPress?: () => void };
function ask(over: Partial<typeof mockUnsent>) {
  Object.assign(mockUnsent, { orders: 0, actions: 0, visits: 0, shops: 0, sales: 0, total: 0, refused: 0 }, over);
  alert.mockClear();
  confirmSignOut(out);
  const [title, text, buttons] = alert.mock.calls[0] as [string, string, Button[]];
  return { title, text, buttons };
}
afterEach(() => { useLangStore.setState({ lang: "ru" }); });

it("всё ушло — обычный вопрос", () => {
  const { title, text, buttons } = ask({});
  expect([title, text]).toEqual(["Выйти из аккаунта?", "Чтобы войти снова, понадобится пароль."]);
  expect(buttons.map(b => b.text)).toEqual(["Остаться", "Выйти"]);
});

it("ждёт отправки — сколько чего, и выход только «всё равно»", () => {
  const { title, text, buttons } = ask({ orders: 1, visits: 3, total: 4 });
  expect(title).toBe("Не всё отправлено");
  expect(text).toBe("Ещё не отправлено: 1 заказ и 3 визита. Это уйдёт, только когда вы снова войдёте на этом телефоне — лучше дождитесь связи.");
  expect(buttons.map(b => b.text)).toEqual(["Остаться", "Всё равно выйти"]);
  expect(out).not.toHaveBeenCalled();
  buttons[1].onPress?.();
  expect(out).toHaveBeenCalledTimes(1);
});

it("сервер не принял — ждать нечего, о связи не говорим", () => {
  expect(ask({ refused: 2 }).text).toBe("Сервер не принял: 2. Посмотрите их перед выходом.");
  expect(ask({ sales: 1, total: 1, refused: 1 }).text.split("\n\n")).toHaveLength(2);
});

it("и по-узбекски", () => {
  useLangStore.setState({ lang: "uz" });
  const { title, text } = ask({ orders: 2, total: 2, refused: 1 });
  expect(title + text).not.toMatch(/[а-яё]/i);
  expect(text).toContain("2 ta buyurtma");
});

it("обе двери наружу спрашивают одинаково: профиль и замок", () => {
  for (const file of ["app/(tabs)/profile.tsx", "src/components/LockScreen.tsx"]) expect(readFileSync(file, "utf8")).toContain("confirmSignOut(() => { void logout()");
});
