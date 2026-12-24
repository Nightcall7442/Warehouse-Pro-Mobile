/**
 * «Долги магазинов»: к кому ехать, кому звонить.
 *
 * Нарочные поломки: сбой показать как «Долгов нет» — падает «не загрузилось»;
 * при выбранном сроке показать весь долг вместо его части — «срок»; неизвестный
 * возраст выдать за ноль дней — «без заказа».
 */
const mockRouter = { back: jest.fn(), push: jest.fn() };
jest.mock("expo-router", () => ({ Redirect: () => null, useRouter: () => mockRouter, useFocusEffect: jest.fn() }));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../lib/outside", () => ({ callPhone: jest.fn() }));
jest.mock("../api", () => ({ getReceivablesAging: jest.fn() }));

import React from "react";
import { fireEvent, screen, within } from "@testing-library/react";
import Debtors from "../../app/(tabs)/debtors";
import type { ReceivablesAging, ShopAging } from "../api";
import { useLangStore } from "../i18n";
import { callPhone } from "../lib/outside";
import { flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const api = require("../api") as Record<string, jest.Mock>;
const NONE = { d0_7: 0, d8_30: 0, d31_60: 0, d60plus: 0 };
const shop = (shopId: number, shopName: string, debt: number, oldestDays: number | null, buckets: Partial<ShopAging["buckets"]>, over: Partial<ShopAging> = {}): ShopAging =>
  ({ shopId, shopName, phone: `+998 90 000 00 0${shopId}`, agentName: "Рустам", debt, oldestDays, buckets: { ...NONE, ...buckets }, unattributed: 0, ...over });
const DATA: ReceivablesAging = {
  totalDebt: 3_100_000, debtorCount: 3, unattributed: 100_000, buckets: { d0_7: 1_000_000, d8_30: 1_600_000, d31_60: 400_000, d60plus: 0 },
  shops: [
    shop(1, "Барака", 2_000_000, 45, { d8_30: 1_600_000, d31_60: 400_000 }),
    shop(2, "Навруз", 1_000_000, 3, { d0_7: 1_000_000 }, { agentName: null, phone: null }),
    shop(3, "Гулистон", 100_000, null, {}, { unattributed: 100_000 }),
  ],
};
const rows = () => [...document.querySelectorAll("[data-testid^=debtor-]")].map(el => el.getAttribute("data-testid"));

beforeEach(() => {
  signIn("supervisor");
  useLangStore.setState({ lang: "ru" });
  api.getReceivablesAging.mockReset().mockResolvedValue(DATA);
});

const show = async () => { const view = showScreen(<Debtors />); await settle(); return view; };

it("итог, просроченное и список от самых старых; ручной долг — первым и без «0 дней»", async () => {
  await show();
  expect(flat(document.body)).toContain("3100000сум3магазина·старшемесяца400000сум");
  expect(rows()).toEqual(["debtor-3", "debtor-1", "debtor-2"]);
  expect(flat(screen.getByTestId("debtor-3"))).toContain("беззаказа");
  expect(flat(screen.getByTestId("debtor-1"))).toBe("БаракаРустам2000000сумвисит45дней");
  expect(flat(screen.getByTestId("debtor-2"))).toContain("агентненазначен");
});

it("звонок — из строки; где телефона нет, кнопка молчит; строка открывает магазин", async () => {
  await show();
  fireEvent.click(screen.getByLabelText("Позвонить: Барака"));
  expect(callPhone).toHaveBeenCalledWith("+998 90 000 00 01");
  expect(screen.getAllByLabelText("Телефона нет")).toHaveLength(1);
  fireEvent.click(screen.getByText("Барака"));
  expect(mockRouter.push).toHaveBeenCalledWith("/shop/1");
});

it("срок: в списке те, чьи деньги в него попали, и ровно этой частью", async () => {
  await show();
  fireEvent.click(screen.getByTestId("debt-age-d8_30"));
  await settle();
  expect(rows()).toEqual(["debtor-1"]);
  expect(flat(screen.getByTestId("debtor-1"))).toContain("1600000сум");
  expect(flat(screen.getByTestId("debtor-1"))).toContain("всегодолжен2000000сум");
  // Второе нажатие снимает отбор.
  fireEvent.click(screen.getByTestId("debt-age-d8_30"));
  await settle();
  expect(rows()).toHaveLength(3);
  fireEvent.click(screen.getByTestId("debt-age-none"));
  await settle();
  expect(rows()).toEqual(["debtor-3"]);
});

it("порядок по сумме и поиск по агенту", async () => {
  await show();
  fireEvent.click(within(screen.getByTestId("debtors-order")).getByText("Сначала крупные"));
  await settle();
  expect(rows()).toEqual(["debtor-1", "debtor-2", "debtor-3"]);
  fireEvent.change(screen.getByTestId("debtors-search"), { target: { value: "рустам" } });
  await settle();
  expect(rows()).toEqual(["debtor-1", "debtor-3"]);
  fireEvent.change(screen.getByTestId("debtors-search"), { target: { value: "ъъъ" } });
  await settle();
  expect(screen.getByText("Ничего не нашлось")).toBeTruthy();
});

it("не загрузилось — сказано так, а не «Долгов нет», и есть «Повторить»", async () => {
  api.getReceivablesAging.mockRejectedValueOnce(new Error("Network Error"));
  await show();
  expect(screen.getByText("Не удалось загрузить долги")).toBeTruthy();
  expect(screen.queryByText("Долгов нет")).toBeNull();
  fireEvent.click(screen.getByText("Повторить"));
  await settle();
  expect(rows()).toHaveLength(3);
});

it("долгов и правда нет", async () => {
  api.getReceivablesAging.mockResolvedValue({ totalDebt: 0, debtorCount: 0, unattributed: 0, buckets: NONE, shops: [] });
  await show();
  expect(screen.getByText("Долгов нет")).toBeTruthy();
  expect(screen.queryByTestId("debt-ages")).toBeNull();
});
