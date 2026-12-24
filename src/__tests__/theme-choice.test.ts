/**
 * Тема: три ответа вместо двух.
 *
 * Переключатель знал только «светлая» и «тёмная»: тронул его раз — и
 * приложение больше никогда не темнело вечером вместе с телефоном.
 *
 * Нарочные поломки: не принимать «system» при запуске — падает «пережила
 * перезапуск»; считать «system» отсутствием выбора — «сильнее темы организации».
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Appearance } from "react-native";
import { themeInForce, useThemeStore } from "../store/theme";

let system: "light" | "dark" = "light";
beforeAll(() => {
  Object.assign(Appearance, { setColorScheme: jest.fn() });
  jest.spyOn(Appearance, "getColorScheme").mockImplementation(() => system);
});
beforeEach(async () => {
  system = "light";
  await AsyncStorage.clear();
  useThemeStore.setState({ userChoice: null, tenantTheme: "auto" });
  theme().setTheme("light");
});
const theme = () => useThemeStore.getState();

it("«как в телефоне» возвращает приложение за телефоном", () => {
  theme().setTheme("dark");
  expect(theme().isDark).toBe(true);
  theme().setTheme("system");
  expect(theme().isDark).toBe(false);
  system = "dark";
  theme().setTheme("system");
  expect(theme().isDark).toBe(true);
});

it("выбор «как в телефоне» сильнее темы организации", () => {
  theme().setTheme("system");
  theme().applyBranding("dark", null);
  expect(theme().isDark).toBe(false);
  expect(themeInForce(theme().userChoice, theme().tenantTheme)).toBe("system");
});

it("«как в телефоне» пережила перезапуск", async () => {
  theme().setTheme("system");
  expect(await AsyncStorage.getItem("app_theme")).toBe("system");
  useThemeStore.setState({ userChoice: null, tenantTheme: "dark" });
  await theme().loadTheme();
  expect(theme().userChoice).toBe("system");
  expect(theme().isDark).toBe(false);
});

it("сам не выбирал — в профиле отмечена тема организации, а её «авто» — это телефон", () => {
  expect(themeInForce(null, "dark")).toBe("dark");
  expect(themeInForce(null, "auto")).toBe("system");
  expect(themeInForce("light", "dark")).toBe("light");
});

it("на глаз та же — приложение не перерисовывается", () => {
  const { colors } = theme();
  theme().setTheme("system");
  expect(theme().colors).toBe(colors);
});
