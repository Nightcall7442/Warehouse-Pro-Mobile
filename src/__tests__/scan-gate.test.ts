/**
 * Камера отдаёт код по много раз в секунду — наружу он выходит один раз.
 *
 * Было: тот же код принимался снова через полторы секунды, даже если коробку
 * не убирали, и количество в заказе росло, пока агент держал телефон. Два кода
 * в одном кадре чередовались и прибавляли без остановки.
 */
import { renderHook } from "@testing-library/react";
import { useScanGate } from "../hooks/useScanGate";

const VODA = "4780000000017";
const SOK = "4780000000024";

describe("useScanGate", () => {
  let now = 0;
  beforeEach(() => { now = 1_000_000; jest.spyOn(Date, "now").mockImplementation(() => now); });
  afterEach(() => jest.restoreAllMocks());

  /** Кадры камеры: каждые 100 мс, пока код виден. */
  function gate() {
    const taken: string[] = [];
    const { result } = renderHook(() => useScanGate(code => { taken.push(code); }));
    return { taken, see: (ms: number, ...codes: string[]) => { for (const end = now + ms; now < end; now += 100) for (const data of codes) result.current({ data }); }, wait: (ms: number) => { now += ms; } };
  }

  it("коробку держат в кадре десять секунд — одно чтение", () => {
    const { taken, see } = gate();
    see(10_000, VODA);
    expect(taken).toEqual([VODA]);
  });

  it("убрали и поднесли опять — второе", () => {
    const { taken, see, wait } = gate();
    see(500, VODA);
    wait(1_600);
    see(500, VODA);
    expect(taken).toEqual([VODA, VODA]);
  });

  it("две коробки рядом — по одному разу каждая, а не вперемешку без конца", () => {
    const { taken, see } = gate();
    see(8_000, VODA, SOK);
    expect(taken).toEqual([VODA, SOK]);
  });

  it("соседняя коробка, мелькнувшая сразу следом, не перебивает; остались на ней — читается", () => {
    const { taken, see } = gate();
    see(100, VODA);
    see(300, SOK);
    expect(taken).toEqual([VODA]);
    see(600, SOK);
    expect(taken).toEqual([VODA, SOK]);
  });

  it("тот же товар с нулём впереди и без — одна коробка", () => {
    const { taken, see } = gate();
    see(1_000, "0012000001291");
    see(1_000, "012000001291");
    expect(taken).toHaveLength(1);
  });

  it("пустое чтение не выходит", () => {
    const { taken, see } = gate();
    see(200, " ");
    expect(taken).toEqual([]);
  });
});
