/** Куда ведёт уведомление: все ссылки, которые пишет сервер, — под каждую роль, и ни одной в никуда. */
jest.mock("expo-router", () => ({ router: { push: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), canDismiss: jest.fn(() => false) } }));
jest.mock("../api", () => ({}));

import type { AppNotification } from "../api";
import { noticeRows, noticeText, placeOf } from "../lib/notices";
import { openPlace } from "../lib/open-place";

const { router } = require("expo-router");
const n = (id: number, createdAt: string, over: Partial<AppNotification> = {}): AppNotification => ({ id, type: "order", title: "т", message: null, isRead: false, link: null, createdAt, ...over });

describe("placeOf", () => {
  it.each([
    ["/orders/12", "agent", "/order/12"],
    ["/orders/12", "courier", "/order/12"],
    ["/orders", "operator", "/(tabs)/orders"],
    // Вкладки «Заказы» нет — и посылать некуда.
    ["/orders", "supervisor", null],
    ["/orders", "courier", null],
    ["/deliveries", "courier", "/(tabs)/deliveries"],
    ["/deliveries", "ceo", "/(tabs)/orders"],
    ["/returns", "operator", "/returns"],
    ["/returns", "agent", null],
    ["/warehouse", "ceo", "/goods"],
    ["/warehouse", "agent", "/(tabs)/catalog"],
    ["/warehouse", "courier", null],
    ["/agent/plans", "agent", "/(tabs)/plan"],
    ["/agent/plans", "merchandiser", "/(tabs)/plan"],
    ["/agent/plans", "supervisor", "/team/plans"],
    ["/agent-kpi", "courier", "/salary"],
    ["/agent-kpi", "ceo", null],
    ["/settings", "agent", null],
    ["https://grafana.example/alert", "ceo", null],
    [null, "agent", null],
    ["/orders/12?tab=chat", "agent", "/order/12"],
  ])("%s, %s → %s", (link, role, place) => {
    expect(placeOf(link, role)).toBe(place);
  });

  it("«Оплата получена» без ссылки не открывает свою зарплату", () => {
    // Раньше туда вело ЛЮБОЕ уведомление вида payment — и «магазин внёс 940 000» тоже.
    expect(placeOf(null, "agent")).toBeNull();
  });
});

describe("openPlace", () => {
  beforeEach(() => jest.clearAllMocks());
  it("страница открывается сверху, вкладка — возвратом к ней", () => {
    openPlace("/order/3");
    expect(router.push).toHaveBeenCalledWith("/order/3");
    openPlace("/(tabs)/orders");
    expect(router.navigate).toHaveBeenCalledWith("/(tabs)/orders");
    router.canDismiss.mockReturnValue(true);
    openPlace("/(tabs)/orders");
    expect(router.dismissTo).toHaveBeenCalledWith("/(tabs)/orders");
    expect(router.push).toHaveBeenCalledTimes(1);
  });
});

describe("noticeRows", () => {
  it("по дням телефона, карточка у каждого дня своя", () => {
    const day = (d: Date) => d.toISOString();
    const items = [n(9, day(new Date(2026, 11, 24, 0, 30))), n(8, day(new Date(2026, 11, 23, 23, 50))), n(7, day(new Date(2026, 11, 23, 9, 0)))];
    expect(noticeRows(items).map(r => (r.type === "day" ? "день" : [r.notice.id, r.first, r.last]))).toEqual(["день", [9, true, true], "день", [8, true, false], [7, false, true]]);
    expect(noticeRows([])).toEqual([]);
  });
});

describe("noticeText", () => {
  it("по-узбекски — если сервер прислал и его; иначе русский, а не пусто", () => {
    const both = n(1, "", { title: "Возврат", message: "Проверьте", titleUz: "Qaytarish", messageUz: "Tekshiring" });
    expect(noticeText(both, "uz")).toEqual({ title: "Qaytarish", message: "Tekshiring" });
    expect(noticeText(both, "ru")).toEqual({ title: "Возврат", message: "Проверьте" });
    expect(noticeText({ ...both, titleUz: null, messageUz: undefined }, "uz")).toEqual({ title: "Возврат", message: "Проверьте" });
  });

  it("сумма не рвётся между строками, прочие пробелы на месте", () => {
    expect(noticeText(n(1, "", { title: "Внесено 940 000 сум" }), "ru").title).toBe("Внесено 940\u00A0000\u00A0сум");
    const said = noticeText(n(1, "", { message: "Мега Фуд · 3 650 000 сум, 12 шт по 1 200 сум" }), "ru").message;
    expect(said).toBe("Мега Фуд · 3\u00A0650\u00A0000\u00A0сум, 12 шт по 1\u00A0200\u00A0сум");
  });
});
