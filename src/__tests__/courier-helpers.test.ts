/**
 * Курьер: день по Ташкенту, маршрут и окно причины, вопрос про слежение раз
 * в день.
 *
 * Нарочные поломки: считать «сегодня» по часам телефона — падает «22:00 по
 * Москве»; убрать запоминание дня в claimGpsOffer — падает «второй выезд».
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { businessToday, addDays, dayLabel, rescheduleDays, RESCHEDULE_DAYS_ON_PHONE } from "../lib/business-day";
import { claimGpsOffer } from "../lib/gps-nudge";
import { failChoice, isLaterDelivery, byRoute } from "../lib/courier-route";

describe("день — по Ташкенту, а не по часам телефона", () => {
  it("22:00 по Москве (19:00 UTC) — в Ташкенте уже полночь: «сегодня» — следующий день", () => {
    expect(businessToday(new Date("2026-10-21T18:59:00Z"))).toBe("2026-10-21");
    expect(businessToday(new Date("2026-10-21T19:00:00Z"))).toBe("2026-10-22");
  });

  it("перенос — неделя вперёд с завтрашнего дня, словами, как говорят вслух", () => {
    const now = new Date("2026-10-21T20:30:00Z"); // в Ташкенте четверг 22.10, 01:30
    const days = rescheduleDays(now, "ru");
    expect(days).toHaveLength(RESCHEDULE_DAYS_ON_PHONE);
    expect(days.map(d => d.date)).toEqual(["2026-10-23", "2026-10-24", "2026-10-25", "2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29"]);
    expect(days.map(d => d.label)).toEqual(["Завтра", "Послезавтра", "Вс 25.10", "Пн 26.10", "Вт 27.10", "Ср 28.10", "Чт 29.10"]);
    expect(rescheduleDays(now, "uz").slice(0, 3).map(d => d.label)).toEqual(["Ertaga", "Indinga", "Ya 25.10"]);
  });

  it("подпись дня и переход через месяц", () => {
    const now = new Date("2026-10-31T06:00:00Z");
    expect(dayLabel("2026-10-31", now, "ru")).toBe("Сегодня");
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
    expect(dayLabel("2026-11-01", now, "ru")).toBe("Завтра");
    expect(dayLabel("не дата", now, "ru")).toBe("не дата");
  });

  it("перенесённый заказ — «позже», пока его день не наступил по Ташкенту", () => {
    const now = new Date("2026-10-21T06:00:00Z");
    expect(isLaterDelivery({ plannedDeliveryDate: "2026-10-22" }, now)).toBe(true);
    expect(isLaterDelivery({ plannedDeliveryDate: "2026-10-22T00:00:00.000Z" }, now)).toBe(true);
    expect(isLaterDelivery({ plannedDeliveryDate: "2026-10-21" }, now)).toBe(false);
    expect(isLaterDelivery({ plannedDeliveryDate: null }, now)).toBe(false);
    expect(isLaterDelivery({}, now)).toBe(false);
  });

  it("маршрут — по месту, без места — в конце, в прежнем порядке", () => {
    const list = [{ id: 1, routeSeq: null }, { id: 2, routeSeq: 3 }, { id: 3 }, { id: 4, routeSeq: 1 }];
    expect(byRoute(list).map(d => d.id)).toEqual([4, 2, 1, 3]);
  });

  it("выбор в окне причины: без кода — ничего; «Другое» — только с пояснением; день — перенос", () => {
    expect(failChoice(null, "", null)).toBeNull();
    expect(failChoice("other", "  ", null)).toBeNull();
    expect(failChoice("other", " Ремонт ", null)).toEqual({ reasonCode: "other", note: "Ремонт" });
    expect(failChoice("shop_closed", "", "2026-10-23")).toEqual({ reasonCode: "shop_closed", date: "2026-10-23" });
  });
});

describe("слежение предлагается раз в день", () => {
  beforeEach(async () => { await AsyncStorage.clear(); });

  it("первый выезд дня — да; второй — нет; на другой день — снова; у сменщика — свой вопрос", async () => {
    const morning = new Date("2026-10-21T04:00:00Z");
    expect(await claimGpsOffer(10, morning)).toBe(true);
    expect(await claimGpsOffer(10, new Date("2026-10-21T11:00:00Z"))).toBe(false);
    expect(await claimGpsOffer(11, morning)).toBe(true);
    expect(await claimGpsOffer(10, new Date("2026-10-22T04:00:00Z"))).toBe(true);
  });

  it("слежение включено — не спрашивает; хранилище не читается — тоже", async () => {
    await AsyncStorage.setItem("gps_auto_track", "true");
    expect(await claimGpsOffer(10)).toBe(false);
    await AsyncStorage.clear();
    jest.spyOn(AsyncStorage, "getItem").mockRejectedValueOnce(new Error("disk"));
    expect(await claimGpsOffer(10)).toBe(false);
  });
});
