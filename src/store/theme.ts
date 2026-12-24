import { create } from "zustand";
import { Appearance } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ThemeColors, paletteFor, setBrandPrimary, updateColors } from "../theme";

/** Что арендатор задаёт в брендинге (поле mobileTheme). */
export type TenantTheme = "light" | "dark" | "auto";

/** Что выбирает человек в профиле. system — «как в телефоне». */
export type ThemeChoice = "light" | "dark" | "system";

interface ThemeState {
  isDark: boolean;
  colors: ThemeColors;
  /**
   * Тема, выбранная человеком на этом телефоне. null — не выбирал.
   *
   * Раньше выбора «не выбирал» не существовало: отсутствие ключа в хранилище
   * читалось как «тёмная». С настройкой арендатора так нельзя — иначе его
   * светлая тема никогда бы не применилась, потому что приложение считало бы,
   * что пользователь уже предпочёл тёмную.
   *
   * «Как в телефоне» — тоже выбор, а не его отсутствие: он сильнее темы,
   * назначенной организацией.
   */
  userChoice: ThemeChoice | null;
  /** Настройка арендатора, пока брендинг не пришёл — «по системе». */
  tenantTheme: TenantTheme;
  setTheme: (choice: ThemeChoice) => void;
  loadTheme: () => Promise<void>;
  /** Применить настройки арендатора: тему и основной цвет. */
  applyBranding: (tenantTheme: TenantTheme, primaryColor: string | null) => void;
}

const THEME_KEY = "app_theme";

/**
 * Системная тема телефона. null (не знаем) считаем тёмной — это то, с чем
 * приложение жило до появления настройки, и менять умолчание незачем.
 */
const systemIsDark = () => Appearance.getColorScheme() !== "light";

/** Что действует сейчас: выбор человека сильнее настройки организации. */
export const themeInForce = (userChoice: ThemeChoice | null, tenantTheme: TenantTheme): ThemeChoice =>
  userChoice ?? (tenantTheme === "auto" ? "system" : tenantTheme);

/** null — решает телефон. */
const chosen = (userChoice: ThemeChoice | null, tenantTheme: TenantTheme): "light" | "dark" | null => {
  const theme = themeInForce(userChoice, tenantTheme);
  return theme === "system" ? null : theme;
};

/**
 * Тему приложения знает и сам телефон.
 *
 * Иначе у тёмного приложения на светлом телефоне белыми оставались вопросы
 * системы, клавиатура iPhone и полоса с кнопками «назад» и «домой» внизу.
 */
let told: "light" | "dark" | "unspecified" = "unspecified";
function tellPhone(theme: "light" | "dark" | null) {
  const scheme = theme ?? "unspecified";
  if (scheme === told) return;
  told = scheme;
  // В браузере (стенд) этого нет.
  Appearance.setColorScheme?.(scheme);
}

function resolveDark(userChoice: ThemeChoice | null, tenantTheme: TenantTheme): boolean {
  const theme = chosen(userChoice, tenantTheme);
  // Сначала сказать, потом спросить: пока телефону велено «тёмная», «как в системе» отвечает «тёмная».
  tellPhone(theme);
  return theme ? theme === "dark" : systemIsDark();
}

let systemWatch: { remove: () => void } | null = null;
/** Цвет бренда, которым палитра покрашена сейчас. */
let painted: string | null = null;

export const useThemeStore = create<ThemeState>((set, get) => ({
  isDark: true,
  colors: paletteFor(true),
  userChoice: null,
  tenantTheme: "auto",

  loadTheme: async () => {
    try {
      const saved = await AsyncStorage.getItem(THEME_KEY);
      const userChoice = saved === "light" || saved === "dark" || saved === "system" ? saved : null;
      const isDark = resolveDark(userChoice, get().tenantTheme);
      set({ userChoice, isDark, colors: paletteFor(isDark) });
      updateColors(isDark);
    } catch { /* theme load failed */ }

    // «Авто» без этого означало бы «как было в системе при запуске»: человек
    // переключает телефон на ночной режим, а приложение остаётся светлым до
    // перезапуска.
    if (!systemWatch) {
      systemWatch = Appearance.addChangeListener(() => {
        const { userChoice, tenantTheme } = get();
        if (chosen(userChoice, tenantTheme)) return;
        const isDark = systemIsDark();
        set({ isDark, colors: paletteFor(isDark) });
        updateColors(isDark);
      });
    }
  },

  /*
    Прежний переключатель знал только «светлая» и «тёмная»: тронул его раз — и
    приложение больше никогда не темнело вечером вместе с телефоном.
  */
  setTheme: (userChoice) => {
    const isDark = resolveDark(userChoice, get().tenantTheme);
    // Та же тема на глаз — палитру не меняем: новая перерисовала бы всё приложение.
    set(isDark === get().isDark ? { userChoice } : { userChoice, isDark, colors: paletteFor(isDark) });
    updateColors(isDark);
    AsyncStorage.setItem(THEME_KEY, userChoice).catch(() => {});
  },

  applyBranding: (tenantTheme, primaryColor) => {
    const isDark = resolveDark(get().userChoice, tenantTheme);
    // Бренд перечитывают после каждого входа, и почти всегда он прежний: новая
    // палитра перерисовала бы всё приложение впустую.
    if (isDark === get().isDark && primaryColor === painted) return set({ tenantTheme });
    painted = primaryColor;
    setBrandPrimary(primaryColor);
    set({ tenantTheme, isDark, colors: paletteFor(isDark) });
    updateColors(isDark);
  },
}));

// Convenience hook
export const useThemeColors = () => useThemeStore(s => s.colors);
