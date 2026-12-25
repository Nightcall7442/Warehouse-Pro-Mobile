/**
 * Язык меняют на ходу, в профиле, а остальные вкладки уже открыты. Суммы и
 * статусы на них React Compiler помнит по данным — и на узбекском экране до
 * перезапуска оставались «сум», «отгружен», «рядом с вами».
 */
import { readFileSync } from "fs";
import { join } from "path";
import { act, render, renderHook } from "@testing-library/react";
import { useEffect } from "react";
import { InLanguage } from "../components/InLanguage";
import { formatMoney, useBrandingStore, useCurrencySymbol } from "../store/branding";
import { useLangStore } from "../i18n";

const speak = (lang: "ru" | "uz") => act(() => { useLangStore.setState({ lang, chosen: true }); });
const pay = (currencySymbol: string, symbolPosition: "before" | "after" = "after") =>
  act(() => { useBrandingStore.setState(s => ({ branding: { ...s.branding, currencySymbol, symbolPosition } })); });
const n = (v: number) => v.toLocaleString("ru");

afterEach(() => { speak("ru"); pay("сум"); });

describe("слово валюты", () => {
  it("на узбекском экране — so'm, на русском — сум, как бы его ни записали в настройках", () => {
    for (const saved of ["сум", "Сум ", "сўм", "so'm", "so‘m", "soʻm", "so’m", "soʼm"]) {
      pay(saved);
      speak("uz");
      expect(formatMoney(52000)).toBe(`${n(52000)} so'm`);
      speak("ru");
      expect(formatMoney(52000)).toBe(`${n(52000)} сум`);
    }
  });

  it("чужой знак и киргизский сом не трогает", () => {
    speak("uz");
    pay("$", "before");
    expect(formatMoney(1500)).toBe(`$ ${n(1500)}`);
    pay("som");
    expect(formatMoney(1500)).toBe(`${n(1500)} som`);
  });

  it("подпись «Сумма, сум» меняется сразу, без перезапуска", () => {
    const { result } = renderHook(() => useCurrencySymbol());
    expect(result.current).toBe("сум");
    speak("uz");
    expect(result.current).toBe("so'm");
  });
});

describe("открытые вкладки после смены языка", () => {
  const mounts = (name: string) => {
    let count = 0;
    const Page = () => { useEffect(() => { count++; }, []); return null; };
    render(<InLanguage screen={name}><Page /></InLanguage>);
    speak("uz");
    return count;
  };

  it("собираются заново — иначе суммы и статусы помнят прежний язык", () => {
    expect(mounts("orders")).toBe(2);
  });

  it("профиль остаётся на месте: язык меняют в нём", () => {
    expect(mounts("profile")).toBe(1);
  });

  it("обёртка стоит на навигаторе вкладок", () => {
    expect(readFileSync(join(__dirname, "..", "..", "app", "(tabs)", "_layout.tsx"), "utf8")).toMatch(/screenLayout=\{.*<InLanguage screen=\{route\.name\}>/);
  });
});
