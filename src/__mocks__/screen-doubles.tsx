/** Общее для проверок экранов: клиент запросов, показ экрана и ответ на вопрос «точно?». */
import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuthStore } from "../store/auth";

export const signIn = (role: string, over: object = {}) => useAuthStore.setState({ user: { id: 1, name: "Тест Тестов", role, ...over } as never, isLoading: false } as never);

export function showScreen(node: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return { client, ...render(<QueryClientProvider client={client}>{node}</QueryClientProvider>) };
}

/** Дождаться, пока уйдут ответы, которых никто не ждёт. */
export const settle = (ms = 30) => act(async () => { await new Promise(r => setTimeout(r, ms)); });

/** Окно «точно?»: нажать «да» (опасная кнопка) или «нет». Возвращает заголовок вопроса. */
export function answer(alert: jest.SpyInstance, yes: boolean): string {
  const [title, , buttons] = alert.mock.calls.at(-1) as Parameters<typeof Alert.alert>;
  act(() => { buttons?.find(b => (yes ? b.style === "destructive" : b.style === "cancel"))?.onPress?.(); });
  return title;
}

/** Набрать количество товара в окне: у строки заказа (line) или у товара в списке. */
export async function typeAmount(id: number, amount: string, at: "line" | "list" = "line") {
  fireEvent.click(screen.getByTestId(at === "line" ? `line-amount-${id}` : `amount-${id}`));
  fireEvent.change(await screen.findByTestId("amount-input"), { target: { value: amount } });
  fireEvent.click(screen.getByTestId("amount-save"));
  await settle();
}

export const flat = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s/g, "");
