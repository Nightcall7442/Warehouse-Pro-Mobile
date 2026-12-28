/**
 * Приложение целиком: настоящие роутер, корень и вкладки — без родной части.
 *
 * Обычно роутер в проверках подменяют двойником, и что он сделает со стопкой
 * страниц, не видно. Подключать первым, раньше самого expo-router.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, cleanup, render } from "@testing-library/react";
import { ExpoRoot, router } from "expo-router";
import RootLayout from "../../app/_layout";
import TabsLayout from "../../app/(tabs)/_layout";
import { useAuthStore } from "../store/auth";

jest.unmock("expo-router/react-navigation");
jest.mock("react-native-screens", () => {
  const { createElement } = jest.requireActual<typeof import("react")>("react");
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  const own: any = { __esModule: true, screensEnabled: () => true, enableScreens: () => {}, featureFlags: { experiment: {} }, compatibilityFlags: {} };
  return new Proxy(own, { get: (_, name: string) => (own[name] ??= ({ children }: any) => createElement(View, null, children)) });
});
jest.mock("expo-router/build/react-navigation/native-stack/views/NativeStackView", () => jest.requireActual("expo-router/build/react-navigation/native-stack/views/NativeStackView.js"));
jest.mock("expo-router/build/react-navigation/elements/MaskedView", () => ({ MaskedView: ({ children }: any) => children }));
jest.mock("expo-router/build/standard-navigation", () => ({}));
jest.mock("expo-router/build/layouts/experimental-stack", () => ({}));
jest.mock("expo-glass-effect", () => ({ isLiquidGlassAvailable: () => false, isGlassEffectAPIAvailable: () => false }));
jest.mock("react-native-safe-area-context", () => {
  const { createContext } = jest.requireActual<typeof import("react")>("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  const frame = { x: 0, y: 0, width: 360, height: 800 };
  const plain = ({ children }: any) => children;
  return {
    SafeAreaInsetsContext: createContext(insets), SafeAreaFrameContext: createContext(frame), initialWindowMetrics: { insets, frame },
    useSafeAreaInsets: () => insets, useSafeAreaFrame: () => frame, SafeAreaProvider: plain, SafeAreaView: plain, SafeAreaListener: plain,
  };
});
jest.mock("expo-splash-screen", () => ({ hideAsync: jest.fn(async () => {}), preventAutoHideAsync: jest.fn(async () => {}) }));
jest.mock("expo-font", () => ({ useFonts: () => [true, null], isLoaded: () => true }));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("@react-native-community/netinfo", () => ({ addEventListener: () => () => {}, fetch: async () => ({ isConnected: true }), useNetInfo: () => ({ isConnected: true }) }));
// Сервер молчит: проверки — про то, что приложение помнит само.
jest.mock("../api", () => {
  const own: any = { __esModule: true, API_BASE: "https://test.local", CLIENT_VERSION: "mobile/test" };
  return new Proxy(own, { get: (_, name: string) => (own[name] ??= jest.fn(async () => null)) });
});
jest.mock("../hooks/usePushNotifications", () => ({ usePushNotifications: () => {} }));
jest.mock("../hooks/useVisitReminders", () => ({ useVisitReminders: () => {} }));
jest.mock("../components/gps/EngineLocator", () => ({ EngineLocator: () => null }));
jest.mock("../backgroundLocation", () => ({ keepTracking: jest.fn(async () => {}), flushPendingLocations: jest.fn(async () => {}), stopBackgroundTracking: jest.fn(async () => {}) }));
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;

export interface Person { id: number; role: string }

/** Сколько раз корень приложения начинал сначала: один запуск — один раз. */
export const starts = jest.fn();

type Pages = Record<string, React.ComponentType>;
export const wait = (ms = 40) => act(async () => { await new Promise(r => setTimeout(r, ms)); });

/** Свернули приложение или вернулись в него. Дважды подряд телефон об одном не говорит. */
export async function turnAway(away: boolean) {
  const state = away ? "hidden" : "visible";
  if (document.visibilityState === state) return;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  await wait(10);
}

/** Окно закрыли, а код живёт дальше: всё, что он помнил, при нём — и прежний вход тоже. */
let alive = false;

/**
 * Запустить приложение: заставка, вход из памяти телефона, первый экран.
 *
 * @param pages Страницы по адресу файла: «(tabs)/shops», «shop/[id]».
 */
export async function startApp(pages: Pages, person: Person | null, location = "/") {
  starts.mockClear();
  await turnAway(false);
  const files: Record<string, { default: React.ComponentType }> = { "./_layout.tsx": { default: RootLayout }, "./(tabs)/_layout.tsx": { default: TabsLayout } };
  for (const [name, Page] of Object.entries(pages)) files[`./${name}.tsx`] = { default: Page };
  const context = Object.assign((name: string) => files[name], { keys: () => Object.keys(files), resolve: (name: string) => name, id: "app" });
  // Вход читается из памяти телефона не сразу: до этого приложение не знает, чьё оно. Читается и при живом коде — поверх прежнего.
  useAuthStore.setState({
    ...(alive ? {} : { user: null, isAuthenticated: false, isLoading: true }),
    hydrate: async () => {
      starts();
      useAuthStore.setState({ isLoading: true });
      await new Promise(r => setTimeout(r, 5));
      useAuthStore.setState({ user: person as never, isAuthenticated: person !== null, isLoading: false });
    },
  } as never);
  alive = false;
  render(<ExpoRoot context={context as never} location={location} />);
  await wait();
}

/** Телефон закрыл свёрнутое приложение: дописать ничего нельзя, на диске — что успело лечь. */
export async function phoneCloses() {
  await turnAway(true);
  const kept = await AsyncStorage.multiGet(await AsyncStorage.getAllKeys());
  cleanup();
  await wait(10);
  await AsyncStorage.clear();
  await AsyncStorage.multiSet(kept as [string, string][]);
}

/** Окно смахнули из «недавних», а слежение держит код живым: экраны закрываются сами, и дописать им можно всё. */
export async function swipedAway() {
  await turnAway(true);
  cleanup();
  await wait(10);
  alive = true;
}

export const go = async (href: string) => { act(() => router.push(href as never)); await wait(10); };
export const back = async () => { act(() => router.back()); await wait(10); };
