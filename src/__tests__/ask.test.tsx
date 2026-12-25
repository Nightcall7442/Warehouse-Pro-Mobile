/**
 * Вопросы и предупреждения — в виде приложения, а не серым системным окном.
 *
 * ── Что было ──────────────────────────────────────────────────────────
 *
 * «Отменить заказ?», «Фото магазина», «Заказ НЕ сохранён» показывала система:
 * квадрат с кнопками ЗАГЛАВНЫМИ буквами, в тёмной теме светлый. Теперь это
 * шторка, и у неё те же обязанности, что были у окна: ответ один, закрыть мимо
 * можно только то, где отказ ничего не делает.
 *
 * Нарочные поломки: в answer() не смотреть на answered — падает «дважды»; в
 * AskSheet считать «Отмену» немой всегда — падает «черновик»; в ask() убрать
 * locked — падает «под замком»; Alert.alert на любом экране — падает последний.
 */
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import React from "react";
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";
import { Alert, BackHandler, Platform } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { AskHost } from "../components/kit/AskHost";
import { SheetHost } from "../components/kit/SheetHost";
import { ask, useQuestions } from "../lib/ask";
import { useLangStore } from "../i18n";
import { useLockStore } from "../store/lock";

const os = Platform.OS;
const system = jest.spyOn(Alert, "alert").mockImplementation(() => {});
/** Подписчики системной «назад»: телефон зовёт последнего. */
let backs: (() => boolean)[] = [];
jest.spyOn(BackHandler, "addEventListener").mockImplementation(((_: string, on: () => boolean) => {
  backs.push(on);
  return { remove: () => { backs = backs.filter(b => b !== on); } };
}) as never);
const back = () => act(() => { backs.at(-1)?.(); });

const root = () => render(<><SheetHost /><AskHost /></>);
const say = (...q: Parameters<typeof ask>) => act(() => ask(...q));
const press = (label: string) => fireEvent.click(screen.getByLabelText(label));
/** Подложка: нажатие мимо шторки. */
const past = () => fireEvent.click(document.querySelector('[data-testid="ask"]')!.previousElementSibling!.firstElementChild!);

beforeEach(() => {
  (Platform as { OS: string }).OS = "android";
  backs = [];
  system.mockClear();
  useLangStore.setState({ lang: "ru" });
  useLockStore.setState({ locked: false });
});
afterEach(() => { (Platform as { OS: string }).OS = os; });

it("вопрос выезжает шторкой; «Нет» закрывает и ничего не делает", () => {
  const cancel = jest.fn();
  root();
  say("Отменить заказ?", "Это действие нельзя отменить.", [{ text: "Нет", style: "cancel" }, { text: "Да, отменить", style: "destructive", onPress: cancel }]);
  expect(screen.getByText("Отменить заказ?")).toBeTruthy();
  expect(screen.getByText("Это действие нельзя отменить.")).toBeTruthy();
  expect(system).not.toHaveBeenCalled();
  press("Нет");
  expect(screen.queryByText("Отменить заказ?")).toBeNull();
  expect(cancel).not.toHaveBeenCalled();
});

it("нажали дважды — ответ один", () => {
  const cancel = jest.fn();
  root();
  say("Отменить заказ?", undefined, [{ text: "Нет", style: "cancel" }, { text: "Да, отменить", style: "destructive", onPress: cancel }]);
  const yes = screen.getByLabelText("Да, отменить");
  act(() => { fireEvent.click(yes); fireEvent.click(yes); });
  expect(cancel).toHaveBeenCalledTimes(1);
});

it("мимо шторки и системной «назад» — это «Отмена»", () => {
  const drop = jest.fn();
  root();
  for (const leave of [past, back]) {
    say("Удалить из очереди?", "Заказ не будет отправлен.", [{ text: "Отмена", style: "cancel" }, { text: "Удалить", style: "destructive", onPress: drop }]);
    leave();
    expect(screen.queryByText("Удалить из очереди?")).toBeNull();
  }
  expect(drop).not.toHaveBeenCalled();
});

it("черновик мимо не стирают: у такого вопроса «Начать заново» — это действие, и он ждёт ответа", () => {
  const [wipe, go] = [jest.fn(), jest.fn()];
  root();
  say("Продолжить черновик?", "Найден неотправленный заказ", [{ text: "Начать заново", style: "cancel", onPress: wipe }, { text: "Продолжить", onPress: go }]);
  past();
  back();
  expect(screen.getByText("Продолжить черновик?")).toBeTruthy();
  expect(wipe).not.toHaveBeenCalled();
  press("Продолжить");
  expect(go).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Продолжить черновик?")).toBeNull();
});

it("предупреждение закрывают только рукой, и второе ждёт, пока прочтут первое", () => {
  root();
  say("Заказ НЕ сохранён", "На телефоне нет места");
  say("Отметка НЕ сохранена", "На телефоне нет места");
  past();
  back();
  expect(screen.getByText("Заказ НЕ сохранён")).toBeTruthy();
  expect(screen.queryByText("Отметка НЕ сохранена")).toBeNull();
  press("Понятно");
  expect(screen.queryByText("Заказ НЕ сохранён")).toBeNull();
  press("Понятно");
  expect(useQuestions.getState().list).toHaveLength(0);
});

it("тот же вопрос второй раз не встаёт в очередь, а после ответа задаётся снова", () => {
  root();
  const again = () => ask("Фото не загрузилось", "Нет связи", [{ text: "Отмена", style: "cancel" }, { text: "Повторить", onPress: again }]);
  act(() => { again(); again(); });
  expect(useQuestions.getState().list).toHaveLength(1);
  // «Повторить» снова не вышло — человек должен об этом узнать.
  press("Повторить");
  expect(screen.getByText("Фото не загрузилось")).toBeTruthy();
  press("Отмена");
  expect(screen.queryByText("Фото не загрузилось")).toBeNull();
});

it("окном системы — на iPhone, под замком и там, где корня нет", () => {
  const q = ["Выйти из аккаунта?", "Понадобится пароль.", [{ text: "Остаться", style: "cancel" as const }]] as const;
  ask(q[0], q[1], [...q[2]]);
  expect(system).toHaveBeenLastCalledWith(...q);
  root();
  act(() => useLockStore.setState({ locked: true }));
  say(q[0], q[1], [...q[2]]);
  act(() => useLockStore.setState({ locked: false }));
  (Platform as { OS: string }).OS = "ios";
  say(q[0], q[1], [...q[2]]);
  expect(system).toHaveBeenCalledTimes(3);
  expect(useQuestions.getState().list).toHaveLength(0);
});

it("системное окно зовёт один файл — остальные спрашивают через ask", () => {
  const top = join(__dirname, "..", "..");
  const walk = (dir: string): string[] => readdirSync(dir).flatMap(f => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return /^__/.test(f) ? [] : walk(p);
    return /\.tsx?$/.test(f) && /\bAlert\.(alert|prompt)\(/.test(readFileSync(p, "utf8")) ? [relative(top, p).replace(/\\/g, "/")] : [];
  });
  expect([...walk(join(top, "src")), ...walk(join(top, "app"))]).toEqual(["src/lib/ask.ts"]);
});
