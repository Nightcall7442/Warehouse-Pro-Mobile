/**
 * Возвраты: офис отвечает на них с телефона.
 *
 * Нарочные поломки: провести возврат без вопроса — падает «на склад
 * спрашивает»; отправить «списать» вместо «на склад» — падает там же; пустить
 * агента — падает «чужой роли».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
const mockRedirect = jest.fn();
jest.mock("expo-router", () => ({
  Redirect: (p: { href: string }) => { mockRedirect(p.href); return null; },
  useRouter: () => mockRouter,
  router: mockRouter,
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect } = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- настоящий зовёт раз на фокус
    useEffect(() => cb(), []);
  },
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("../api", () => ({ getReturns: jest.fn(), setReturnStatus: jest.fn() }));

import React from "react";
import { Alert } from "react-native";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import ReturnsScreen from "../../app/returns";
import { answer, flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";
import { useLangStore } from "../i18n";

const api = require("../api") as Record<string, jest.Mock>;
const item = (id: number, status: string, over: object = {}) => ({ id, returnNumber: `RET-${id}`, orderId: 100 + id, shopId: 1, shopName: `Лавка ${id}`, status, reason: "wrong_item", notes: "перепутали вкус", totalAmount: "84000", createdAt: "2026-12-24T06:00:00.000Z", createdByName: "Рустам", ...over });
const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
let stock: ReturnType<typeof item>[];

beforeEach(() => {
  useLangStore.setState({ lang: "ru" });
  signIn("operator");
  stock = [item(1, "pending"), item(2, "approved"), item(3, "approved", { reason: "expired", notes: null }), item(4, "rejected"), item(5, "completed")];
  alert.mockClear(); mockRedirect.mockClear(); mockRouter.push.mockClear();
  api.getReturns.mockReset().mockImplementation(async (f: { status?: string } = {}) => { const data = stock.filter(r => !f.status || r.status === f.status); return { data, total: data.length }; });
  api.setReturnStatus.mockReset().mockResolvedValue(undefined);
});

it.each(["agent", "supervisor", "courier"])("чужой роли (%s) не открываются", (role) => {
  signIn(role);
  showScreen(<ReturnsScreen />);
  expect(mockRedirect).toHaveBeenCalledWith("/");
  expect(api.getReturns).not.toHaveBeenCalled();
});

it("сначала — те, что ждут ответа: магазин, сумма, причина и чьи слова; ведёт в заказ", async () => {
  showScreen(<ReturnsScreen />);
  const card = await screen.findByTestId("return-1");
  expect(flat(card)).toContain("Лавка1");
  expect(flat(card)).toContain("84000сум");
  expect(card.textContent).toContain("Рустам: перепутали вкус");
  expect(screen.queryByTestId("return-2")).toBeNull();
  await waitFor(() => expect(flat(screen.getByTestId("returns-filter"))).toBe("Ждутответа1Принятьтовар2Все"));
  fireEvent.click(screen.getByText("Лавка 1"));
  expect(mockRouter.push).toHaveBeenCalledWith("/order/101");
});

it("одобрить — сразу; отклонить — только после «да»", async () => {
  showScreen(<ReturnsScreen />);
  fireEvent.click(await screen.findByTestId("return-rejected-1"));
  expect(answer(alert, false)).toBe("Отклонить возврат?");
  await settle();
  expect(api.setReturnStatus).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("return-rejected-1"));
  answer(alert, true);
  await waitFor(() => expect(api.setReturnStatus).toHaveBeenLastCalledWith(1, "rejected", undefined));
  await settle();
  fireEvent.click(screen.getByTestId("return-approved-1"));
  await waitFor(() => expect(api.setReturnStatus).toHaveBeenLastCalledWith(1, "approved", undefined));
  expect(alert).toHaveBeenCalledTimes(2);
});

it("принять товар: «на склад» и «списать» спрашивают и говорят, что пути назад нет", async () => {
  showScreen(<ReturnsScreen />);
  fireEvent.click(await screen.findByText("Принять товар"));
  fireEvent.click(await screen.findByTestId("return-restock-2"));
  expect(String(alert.mock.calls[0][1])).toContain("Отменить это нельзя");
  expect(api.setReturnStatus).not.toHaveBeenCalled();
  answer(alert, true);
  await waitFor(() => expect(api.setReturnStatus).toHaveBeenLastCalledWith(2, "completed", "restock"));
  fireEvent.click(await screen.findByTestId("return-write_off-3"));
  answer(alert, true);
  await waitFor(() => expect(api.setReturnStatus).toHaveBeenLastCalledWith(3, "completed", "write_off"));
});

it("отказ сервера: возврат остаётся с кнопками", async () => {
  api.setReturnStatus.mockRejectedValue(new Error("Заказ ещё не доставлен"));
  showScreen(<ReturnsScreen />);
  fireEvent.click(await screen.findByTestId("return-approved-1"));
  await waitFor(() => expect(api.setReturnStatus).toHaveBeenCalled());
  await settle();
  expect(screen.getByTestId("return-approved-1")).toBeTruthy();
});

it("решённые — словом и без кнопок", async () => {
  showScreen(<ReturnsScreen />);
  fireEvent.click(await screen.findByText("Все"));
  expect(await screen.findByText("Отклонён")).toBeTruthy();
  expect(screen.getByText("Проведён")).toBeTruthy();
  for (const key of ["approved", "rejected", "restock", "write_off"]) for (const id of [4, 5]) expect(screen.queryByTestId(`return-${key}-${id}`)).toBeNull();
});

it("сбой связи — не «всё разобрано»", async () => {
  api.getReturns.mockRejectedValue(new Error("Network Error"));
  const lost = showScreen(<ReturnsScreen />);
  expect(await screen.findByText("Не удалось загрузить возвраты")).toBeTruthy();
  lost.unmount();
  stock = [];
  api.getReturns.mockResolvedValue({ data: [], total: 0 });
  showScreen(<ReturnsScreen />);
  expect(await screen.findByText("Всё разобрано")).toBeTruthy();
});
