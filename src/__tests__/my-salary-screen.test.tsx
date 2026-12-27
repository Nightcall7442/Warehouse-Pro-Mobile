/**
 * «Моя зарплата»: месяцы, разбор суммы, выдачи и «Получил».
 *
 * Нарочные поломки: сбой выдач показать пустым списком — падает «выдачи не
 * загрузились»; остаток считать по всем выдачам — «за прошлый месяц»; листать
 * без первого месяца — «старый сервер»; переплату прятать нулём — «больше»;
 * растягивать название строки (flexGrow) — «уходит под строку».
 */
const mockRouter = { back: jest.fn(), push: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter, useFocusEffect: jest.fn() }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../api", () => ({ getMySalary: jest.fn(), getMyPayouts: jest.fn(), confirmPayout: jest.fn() }));

import React from "react";
import { act, fireEvent, screen, within } from "@testing-library/react";
import Salary from "../../app/salary";
import type { MyPayout, MySalary } from "../api";
import { useLangStore } from "../i18n";
import { monthsSince, wholeMonth } from "../lib/months";
import { useToastStore } from "../store/toast";
import { flat, settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const api = require("../api") as Record<string, jest.Mock>;
const salary = (over: Partial<MySalary> = {}): MySalary => ({
  agentName: "Рустам", period: "", baseSalary: 3_000_000, commissionRate: 2, salesAmount: 100_000_000, commissionAmount: 2_000_000, productRateCount: 0, kpiScore: 80,
  courierPayMode: "per_delivery", deliveryRate: 0, deliveredCount: 0, deliveredAmount: 0, deliveryPay: 0, mealAllowance: 0, travelAllowance: 0, workDays: 0, allowancePay: 0,
  totalSalary: 5_000_000, breakdown: { base: 3_000_000, commission: 2_000_000, fraudDeduction: 0, delivery: 0, allowance: 0 }, firstMonth: wholeMonth(2).key, ...over,
});
const payout = (id: number, amount: number, over: Partial<MyPayout> = {}): MyPayout =>
  ({ id, kind: "payout", amount: amount.toFixed(2), paidAt: "2026-12-05T06:00:00.000Z", note: null, confirmedAt: null, inPeriod: true, ...over });

beforeEach(() => {
  signIn("agent");
  useLangStore.setState({ lang: "ru" });
  useToastStore.setState({ toast: null });
  api.getMySalary.mockReset().mockResolvedValue(salary());
  api.getMyPayouts.mockReset().mockResolvedValue([payout(1, 1_500_000, { kind: "advance" })]);
  api.confirmPayout.mockReset().mockResolvedValue({ success: true });
});

const show = async () => { showScreen(<Salary />); await settle(); };
const rest = () => flat(screen.getByTestId("salary-rest"));
const lines = () => flat(screen.getByTestId("salary-lines"));

it("начислено, выдано и сколько ещё отдадут — рядом; слагаемые проверяются в уме", async () => {
  await show();
  expect(rest()).toBe("Выдано1500000сумОсталосьполучить3500000сум");
  expect(lines()).toBe("Оклад3000000сумКомиссия100000000сум×2%2000000сумНачислено5000000сум");
});

it("рядом не уместились — сумма уходит под строку, а не рвёт слово «Hisoblan-gan»", async () => {
  await show();
  const label = within(screen.getByTestId("salary-lines")).getByText("Начислено").parentElement!;
  expect(getComputedStyle(label.parentElement!).flexWrap).toBe("wrap");
  // Тому, кто один и растёт, и сжимается, телефон не отводит места заранее — и строка не переносится никогда.
  expect(getComputedStyle(label).flexGrow || "0").toBe("0");
});

it("дробный процент — с запятой, как суммы рядом", async () => {
  api.getMySalary.mockResolvedValue(salary({ commissionRate: 3.5 }));
  await show();
  expect(lines()).toContain("×3,5%");
});

it("свой процент у товаров: выдуманного умножения нет", async () => {
  api.getMySalary.mockResolvedValue(salary({ productRateCount: 4 }));
  await show();
  expect(lines()).toContain("у4товаровсвойпроцент");
  expect(lines()).not.toContain("×2%");
});

it("курьеру — доставки, дорожные и недостача, а не комиссия", async () => {
  signIn("courier");
  api.getMySalary.mockResolvedValue(salary({
    commissionRate: 0, commissionAmount: 0, deliveredCount: 118, deliveryRate: 15_000, deliveryPay: 1_770_000, workDays: 20, mealAllowance: 30_000, travelAllowance: 20_000, allowancePay: 1_000_000,
    breakdown: { base: 3_000_000, commission: 0, fraudDeduction: 0, cashShortage: -84_000, delivery: 1_770_000, allowance: 1_000_000 }, cashShortageLeft: 36_000, totalSalary: 5_686_000,
  }));
  await show();
  expect(lines()).toContain("Задоставки118×15000сум1770000сум");
  expect(lines()).toContain("Обедидорожные20раб.дн.×50000сум1000000сум");
  expect(lines()).toContain("Недостача,удержаноещё36000сумнеудержано−84000сум");
  expect(lines()).not.toContain("Комиссия");
});

it("выданное за прошлый месяц видно, но остаток этого не уменьшает", async () => {
  api.getMyPayouts.mockResolvedValue([payout(1, 1_000_000), payout(2, 3_000_000, { inPeriod: false, forDay: "2026-11-30" })]);
  await show();
  expect(rest()).toBe("Выдано1000000сумОсталосьполучить4000000сум");
  expect(flat(screen.getByTestId("payout-2"))).toContain("5декабря·заноябрь");
});

it("выдали больше начисленного — сказано, на сколько", async () => {
  api.getMyPayouts.mockResolvedValue([payout(1, 5_400_000)]);
  await show();
  expect(rest()).toBe("Выдано5400000сумВыданобольшена400000сум");
});

it("выдачи не загрузились: не «денег не давали» и остаток не назван", async () => {
  api.getMyPayouts.mockRejectedValueOnce(new Error("Network Error"));
  await show();
  expect(screen.getByText("Выдачи не загрузились")).toBeTruthy();
  expect(screen.queryByTestId("salary-rest")).toBeNull();
  expect(screen.queryByText("В этом месяце выдач не было")).toBeNull();
  fireEvent.click(screen.getByText("Повторить"));
  await settle();
  expect(rest()).toContain("Выдано1500000сум");
});

it("зарплата не загрузилась — словами и с «Повторить»; выдачи при этом видны", async () => {
  api.getMySalary.mockRejectedValueOnce(new Error("Network Error"));
  await show();
  expect(screen.getByText("Не удалось загрузить зарплату")).toBeTruthy();
  expect(screen.getByTestId("payout-1")).toBeTruthy();
  fireEvent.click(screen.getByText("Повторить"));
  await settle();
  expect(lines()).toContain("Начислено5000000сум");
});

it("прошлый месяц: и расчёт, и выдачи — его; дальше месяца приёма не листается", async () => {
  await show();
  expect(api.getMySalary).toHaveBeenCalledTimes(1);
  api.getMySalary.mockImplementation(async (_: string, back = 0) => salary(back ? { totalSalary: 6_000_000 } : {}));
  api.getMyPayouts.mockImplementation(async (_: string, back = 0) => (back ? [payout(9, 6_000_000, { confirmedAt: "2026-12-02T06:00:00.000Z" })] : []));
  fireEvent.click(screen.getByTestId("month-prev"));
  await settle();
  expect(api.getMySalary).toHaveBeenLastCalledWith("month", 1);
  expect(api.getMyPayouts).toHaveBeenLastCalledWith("month", 1);
  expect(rest()).toBe("Выдано6000000сумОсталосьполучить0сум");
  expect(flat(screen.getByTestId("payout-9"))).toContain("подтверждено");
  fireEvent.click(screen.getByTestId("month-prev"));
  await settle();
  const asked = api.getMySalary.mock.calls.length;
  fireEvent.click(screen.getByTestId("month-prev"));
  await settle();
  expect(api.getMySalary).toHaveBeenCalledTimes(asked);
  expect(api.getMySalary).not.toHaveBeenCalledWith("month", 3);
});

it("старый сервер прошлых месяцев не отдаёт — и листать не предлагается", async () => {
  api.getMySalary.mockResolvedValue(salary({ firstMonth: undefined }));
  await show();
  fireEvent.click(screen.getByTestId("month-prev"));
  await settle();
  expect(api.getMySalary).toHaveBeenCalledTimes(1);
  expect([monthsSince(undefined), monthsSince("2026-10", new Date(2026, 11, 24)), monthsSince("2025-11", new Date(2026, 1, 1)), monthsSince("2027-01", new Date(2026, 11, 24))]).toEqual([0, 2, 3, 0]);
});

it("«Получил»: два касания — одно подтверждение, подтверждённое второй раз не спрашивают", async () => {
  let done: (v: unknown) => void = () => {};
  api.confirmPayout.mockImplementation(() => new Promise(r => { done = r; }));
  await show();
  const button = screen.getByLabelText("Подтвердить получение денег");
  act(() => { button.click(); button.click(); });
  await settle();
  act(() => { button.click(); });
  expect(api.confirmPayout).toHaveBeenCalledTimes(1);
  api.getMyPayouts.mockResolvedValue([payout(1, 1_500_000, { confirmedAt: "2026-12-24T06:00:00.000Z" })]);
  done({ success: true });
  await settle();
  expect(useToastStore.getState().toast?.message).toBe("Получение подтверждено");
  expect(screen.queryByLabelText("Подтвердить получение денег")).toBeNull();
  expect(flat(screen.getByTestId("payout-1"))).toContain("подтверждено");
});
