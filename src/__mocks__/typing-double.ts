/**
 * Клавиатура в проверке.
 *
 * В jsdom её нет, но есть поле с курсором — на телефоне при таком поле она и
 * открыта. Поле, убранное с экрана вместе с курсором, оставило бы её висеть
 * (lib/keyboard): такие попадают в список.
 */
import { act } from "@testing-library/react";
import { TextInput } from "react-native";

const state = TextInput.State as unknown as { currentlyFocusedInput?: () => Element | null };
/** Поле, в котором стоит курсор. */
export const typingIn = (): Element | null => (/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "") ? document.activeElement : null);

/** Возвращает список полей, ушедших с экрана раньше своей клавиатуры. */
export function watchKeyboard(): string[] {
  const hung: string[] = [];
  const remove = Object.getOwnPropertyDescriptor(Node.prototype, "removeChild")!;
  beforeEach(() => {
    hung.length = 0;
    state.currentlyFocusedInput = typingIn;
    Object.defineProperty(Node.prototype, "removeChild", {
      ...remove,
      value(this: Node, child: Node) {
        const at = typingIn();
        if (at && child.contains(at)) hung.push(at.getAttribute("data-testid") ?? at.getAttribute("placeholder") ?? "поле");
        return (remove.value as (child: Node) => Node).call(this, child);
      },
    });
  });
  afterEach(() => { delete state.currentlyFocusedInput; Object.defineProperty(Node.prototype, "removeChild", remove); });
  return hung;
}

/** Поставить курсор в поле, как пальцем. */
export const tapField = (field: HTMLElement) => act(() => { field.focus(); });
/** Подождать, пока клавиатура уйдёт: экран меняется мигом позже. */
export const keyboardAway = () => act(async () => { await new Promise(r => setTimeout(r, 90)); });
