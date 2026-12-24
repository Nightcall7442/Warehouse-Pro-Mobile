import { readFileSync } from "fs";
import { join } from "path";

/**
 * Итоги «План / Факт» в «Нормах» читаются целиком.
 *
 * 25.09.2026: в карточке на треть ширины полные суммы обрезались
 * «41 400 00…» (в вебе) или ужимались до мелкого (на телефоне). Число сжатое —
 * «41,4 млн», а место в ряду делится по содержимому: «495,4 млн» рядом с «84%»
 * при трёх равных долях снова резалось.
 *
 * Нарочная поломка: верни formatMoney(totalTarget) или равные доли — падает.
 */
const read = (...p: string[]) => readFileSync(join(__dirname, "..", "..", ...p), "utf8").replace(/\r\n/g, "\n");

describe("итоги «Норм»", () => {
  it("«План» и «Факт» — сжатым числом", () => {
    const src = read("app", "(tabs)", "targets.tsx");
    expect(src).toContain("value: money(totalTarget)");
    expect(src).toContain("value: money(totalActual)");
    expect(src).not.toContain("formatMoney(");
  });

  it("место в ряду — по содержимому, а не поровну", () => {
    const src = read("src", "components", "director", "Figures.tsx");
    expect(src).toContain('flexGrow: 1, flexShrink: 1, flexBasis: "auto"');
  });
});
