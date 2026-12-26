/**
 * Страница «Уведомления».
 *
 * Было: из восьми видов ссылок нажатие понимало две; сбой счётчика читался
 * «Всё прочитано»; сбой списка — без кнопки «Повторить»; вернулся к списку —
 * открытое ещё светится непрочитанным, пока не перечитаются все страницы.
 */
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../api", () => ({ getNotifications: jest.fn(), getNotificationCounts: jest.fn(), markNotificationRead: jest.fn(), markAllNotificationsRead: jest.fn() }));
const mockRouter = { push: jest.fn(), back: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), canDismiss: () => true };
jest.mock("expo-router", () => ({
  get router() { return mockRouter; },
  useRouter: () => mockRouter,
  useFocusEffect: (cb: () => void | (() => void)) => { const { useEffect } = require("react"); useEffect(() => cb(), [cb]); },
}));

import React from "react";
import { act, fireEvent, screen } from "@testing-library/react";
import * as realApi from "../api";
import { useLangStore } from "../i18n";
import { useToastStore } from "../store/toast";
import Notices from "../../app/notifications";
import { settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const api = realApi as unknown as Record<"getNotifications" | "getNotificationCounts" | "markNotificationRead" | "markAllNotificationsRead", jest.Mock>;
const today = (h: number) => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, h).toISOString(); };
/** Собирается у каждой проверки заново: взятое при загрузке файла «сегодня» после полуночи — уже вчера. */
const list = () => [
  { id: 5, type: "order", title: "Заказ ORD-9 доставлен", message: "Дилшод Маркет", titleUz: "ORD-9 yetkazildi", messageUz: null, isRead: false, link: "/orders/9", createdAt: today(3) },
  { id: 4, type: "payment", title: "Оплата получена", message: "Дилшод Маркет внёс 940 000 сум", isRead: false, link: null, createdAt: today(2) },
  { id: 3, type: "system", title: "Вам перенесли визит", message: null, isRead: true, link: "/agent/plans", createdAt: "2026-01-05T05:00:00Z" },
];
const row = (id: number) => screen.getByTestId(`notice-${id}`);
const dot = (id: number) => screen.queryByTestId(`unread-${id}`);

beforeEach(() => {
  jest.clearAllMocks();
  useLangStore.setState({ lang: "ru" });
  useToastStore.setState({ toast: null });
  signIn("agent");
  api.getNotifications.mockReset().mockResolvedValue({ items: list(), hasMore: false });
  api.getNotificationCounts.mockReset().mockResolvedValue({ unread: 2, byType: {} });
  api.markNotificationRead.mockReset().mockResolvedValue({ success: true });
  api.markAllNotificationsRead.mockReset().mockResolvedValue({ success: true });
});

it("нажал — открылось своё место, а строка потускнела сразу, не перечитывая список", async () => {
  showScreen(<Notices />);
  await screen.findByText("Заказ ORD-9 доставлен");
  expect(dot(5)).toBeTruthy();
  fireEvent.click(row(5));
  await settle();
  expect(mockRouter.push).toHaveBeenCalledWith("/order/9");
  expect(api.markNotificationRead).toHaveBeenCalledWith(5);
  expect(dot(5)).toBeNull();
  expect(api.getNotifications).toHaveBeenCalledTimes(1);

  // Прочитанное открывается, но второй раз не отмечается; вкладка — возвратом к ней.
  fireEvent.click(row(3));
  expect(mockRouter.dismissTo).toHaveBeenCalledWith("/(tabs)/plan");
  expect(api.markNotificationRead).toHaveBeenCalledTimes(1);
});

it("чужая оплата не ведёт в свою зарплату: нажатие только отмечает", async () => {
  showScreen(<Notices />);
  await screen.findByText("Оплата получена");
  fireEvent.click(row(4));
  await settle();
  expect(api.markNotificationRead).toHaveBeenCalledWith(4);
  expect(mockRouter.push).not.toHaveBeenCalled();
  expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  expect(dot(4)).toBeNull();
});

it("отметка не дошла — список перечитан, и непрочитанное снова светится", async () => {
  api.markNotificationRead.mockRejectedValue(new Error("Network Error"));
  showScreen(<Notices />);
  await screen.findByText("Оплата получена");
  fireEvent.click(row(4));
  await settle();
  expect(api.getNotifications).toHaveBeenCalledTimes(2);
  expect(dot(4)).toBeTruthy();
  expect(useToastStore.getState().toast).toBeNull();
});

it("по дням: «Сегодня» и число", async () => {
  showScreen(<Notices />);
  expect(await screen.findByText("Сегодня")).toBeTruthy();
  expect(screen.getByText(/^5 января/)).toBeTruthy();
});

it("счётчик не загрузился — «Всё прочитано» не сказано, список на месте", async () => {
  api.getNotificationCounts.mockRejectedValue(new Error("Network Error"));
  showScreen(<Notices />);
  await screen.findByText("Оплата получена");
  expect(screen.queryByText("Всё прочитано")).toBeNull();
  expect(screen.getByText("Непрочитанные")).toBeTruthy();
});

it("не загрузилось — причина и «Повторить»", async () => {
  api.getNotifications.mockRejectedValue(new Error("Network Error"));
  showScreen(<Notices />);
  await screen.findByText("Не удалось загрузить уведомления");
  expect(screen.queryByText("Уведомлений нет")).toBeNull();
  api.getNotifications.mockResolvedValue({ items: list(), hasMore: false });
  fireEvent.click(screen.getByText("Повторить"));
  expect(await screen.findByText("Оплата получена")).toBeTruthy();
});

it("«Непрочитанные · N» спрашивает у сервера только их; «отметить всё» гасит и число", async () => {
  showScreen(<Notices />);
  fireEvent.click(await screen.findByText("Непрочитанные · 2"));
  await settle();
  expect(api.getNotifications).toHaveBeenLastCalledWith({ unreadOnly: true, cursor: undefined });
  api.getNotificationCounts.mockResolvedValue({ unread: 0, byType: {} });
  api.getNotifications.mockResolvedValue({ items: [], hasMore: false });
  await act(async () => { fireEvent.click(screen.getByLabelText("Отметить всё прочитанным")); });
  await settle();
  expect(api.markAllNotificationsRead).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Непрочитанных нет")).toBeTruthy();
  expect(screen.queryByLabelText("Отметить всё прочитанным")).toBeNull();
});

it("по-узбекски — узбекский текст сервера; его нет — русский", async () => {
  useLangStore.setState({ lang: "uz" });
  showScreen(<Notices />);
  expect(await screen.findByText("ORD-9 yetkazildi")).toBeTruthy();
  expect(screen.getByText("Оплата получена")).toBeTruthy();
  expect(screen.getByText("Bugun")).toBeTruthy();
});
