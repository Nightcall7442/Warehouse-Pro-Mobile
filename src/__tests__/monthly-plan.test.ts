jest.mock("../api", () => ({ getMyQuota: jest.fn() }));
jest.mock("../store/theme", () => ({ useThemeColors: () => ({}) }));
jest.mock("../components/Animated", () => ({ ShimmerSkeleton: () => null }));

import { computePace, money, moneyPair, quotaOverall, quotaParts } from "../lib/monthly-plan";
import type { MyQuota } from "../api";

/**
 * The pace verdict is the whole point of the card: a bare percentage can't tell
 * an agent whether their month is going well, because the same number means
 * opposite things on day 5 and day 25. If this logic is wrong the card is
 * actively misleading — it would reassure someone who is behind.
 */
function quota(over: {
  actual: number;
  target: number;
  daysElapsed: number;
  daysTotal?: number;
}): MyQuota {
  const daysTotal = over.daysTotal ?? 30;
  const pct = over.target > 0 ? Math.min(100, Math.round((over.actual / over.target) * 100)) : 0;
  return {
    revenue: { target: over.target, actual: over.actual, pct },
    orders: { target: 0, actual: 0, pct: 0 },
    visits: { target: 0, actual: 0, pct: 0 },
    month: "2026-08-01",
    daysTotal,
    daysElapsed: over.daysElapsed,
  };
}

/** Число с единицей не рвётся между строками — пробел неразрывный; в проверках пишем обычный. */
const plain = (text: string) => text.replace(/\u00a0/g, " ");
const plainPair = (a: number, b: number) => moneyPair(a, b).map(plain);

describe("computePace", () => {
  it("рабочие дни названы — темп по ним, а не по календарю", () => {
    // 24 декабря из 31, рабочих прошло 20 из 26: осталось шесть, а не семь.
    const q = { ...quota({ actual: 40, target: 100, daysElapsed: 24, daysTotal: 31 }), workDays: { total: 26, passed: 20, left: 6 } };
    expect(computePace(q)).toMatchObject({ expectedPct: 77, daysLeft: 6, perDay: 10 });
    // Последнее воскресенье месяца: рабочих дней нет, календарный — есть.
    expect(computePace({ ...q, workDays: { total: 26, passed: 26, left: 0 } })).toMatchObject({ expectedPct: 100, daysLeft: 0, perDay: 60 });
  });

  it("expects a straight line through the month", () => {
    expect(computePace(quota({ actual: 0, target: 100, daysElapsed: 10 })).expectedPct).toBe(33);
    expect(computePace(quota({ actual: 0, target: 100, daysElapsed: 15 })).expectedPct).toBe(50);
    expect(computePace(quota({ actual: 0, target: 100, daysElapsed: 30 })).expectedPct).toBe(100);
  });

  // The case that makes the card worth building: identical progress, opposite
  // verdicts, because the calendar moved underneath it.
  it("reads the same 60% as ahead early and behind late", () => {
    expect(computePace(quota({ actual: 60, target: 100, daysElapsed: 5 })).status).toBe("ahead");
    expect(computePace(quota({ actual: 60, target: 100, daysElapsed: 27 })).status).toBe("behind");
  });

  it("does not cry wolf over small wobbles", () => {
    // Orders arrive in lumps; a couple of points either way is noise, and an
    // indicator that flashes red every other day stops being read at all.
    expect(computePace(quota({ actual: 48, target: 100, daysElapsed: 15 })).status).toBe("onTrack");
    expect(computePace(quota({ actual: 53, target: 100, daysElapsed: 15 })).status).toBe("onTrack");
  });

  it("calls the plan done once the money is in, whatever the date", () => {
    const early = computePace(quota({ actual: 100, target: 100, daysElapsed: 3 }));
    expect(early.status).toBe("done");
    expect(early.remaining).toBe(0);
  });

  it("treats overshoot as done rather than as negative work left", () => {
    const over = computePace(quota({ actual: 150, target: 100, daysElapsed: 20 }));
    expect(over.status).toBe("done");
    expect(over.remaining).toBe(0);
  });

  it("spreads what is left across the days that remain", () => {
    const p = computePace(quota({ actual: 40_000_000, target: 100_000_000, daysElapsed: 20 }));
    expect(p.daysLeft).toBe(10);
    expect(p.remaining).toBe(60_000_000);
    expect(p.perDay).toBe(6_000_000);
  });

  // Dividing by the days left is the obvious way to write this and produces
  // Infinity on the last day of the month — printed straight onto the card.
  it("does not divide by zero on the final day", () => {
    const p = computePace(quota({ actual: 10, target: 100, daysElapsed: 30 }));
    expect(p.daysLeft).toBe(0);
    expect(Number.isFinite(p.perDay)).toBe(true);
    expect(p.perDay).toBe(90);
  });

  it("survives a month with no revenue target set", () => {
    const p = computePace(quota({ actual: 0, target: 0, daysElapsed: 10 }));
    expect(p.status).toBe("done");
    expect(Number.isFinite(p.perDay)).toBe(true);
  });

  it("handles a 28-day month without drifting", () => {
    const p = computePace(quota({ actual: 50, target: 100, daysElapsed: 14, daysTotal: 28 }));
    expect(p.expectedPct).toBe(50);
    expect(p.status).toBe("onTrack");
    expect(p.daysLeft).toBe(14);
  });
});

/**
 * Веса частей — 50/30/20, но только между теми, что поставлены.
 *
 * Супервайзер ставит норму по выручке, остальное оставляет пустым: заказы и
 * визиты без цели входили нулями, и закрытая норма читалась как «50 %».
 */
describe("деньги коротко", () => {
  it("круглое — без нуля после запятой; перед круглой единицей не «1000 млн»", () => {
    // Части складываются в целое: 0,71 + 1,85 + 1,45 = 4,01.
    expect([4_010_000, 1_850_000, 1_450_000, 9_999_999, 12_350_000].map(n => plain(money(n)))).toEqual(["4,01 млн", "1,85 млн", "1,45 млн", "10 млн", "12,4 млн"]);
    expect([12_400_000, 150_000_000, 999_960_000, 999_600, 84_300, 0].map(n => plain(money(n)))).toEqual(["12,4 млн", "150 млн", "1 млрд", "1 млн", "84 тыс", "0"]);
  });

  it("пара «сделано / норма»: единица одна, пока она общая", () => {
    expect(plainPair(118_400_000, 150_000_000)).toEqual(["118,4", "150 млн"]);
    expect(plainPair(800_000, 12_000_000)).toEqual(["800 тыс", "12 млн"]);
    expect(plainPair(0, 12_000_000)).toEqual(["0", "12 млн"]);
  });
});

describe("выполнение нормы целиком", () => {
  const full = { month: "2026-12-01", daysTotal: 31, daysElapsed: 10 };
  const part = (actual: number, target: number) => ({ actual, target, pct: 0 });

  it("стоит только выручка и она закрыта — сто процентов", () => {
    expect(quotaOverall({ ...full, revenue: part(120, 100), orders: part(7, 0), visits: part(60, 0) })).toBe(100);
  });

  it("стоят все три — веса как прежде", () => {
    // 0,5·50 + 0,3·100 + 0,2·50 = 65
    expect(quotaOverall({ ...full, revenue: part(50, 100), orders: part(40, 40), visits: part(45, 90) })).toBe(65);
  });

  it("визиты приходят процентами: «45 из 90» — это половина нормы, а не 45", () => {
    expect(quotaParts({ ...full, revenue: part(0, 0), orders: part(0, 0), visits: part(45, 90) })).toEqual([{ key: "visits", weight: 20, actual: 45, target: 90, pct: 50 }]);
  });

  it("не поставлено ничего — числа нет, а не ноль", () => {
    expect(quotaOverall({ ...full, revenue: part(10, 0), orders: part(2, 0), visits: part(80, 0) })).toBeNull();
  });
});
