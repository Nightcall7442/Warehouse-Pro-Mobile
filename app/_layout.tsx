import { useEffect, useState } from "react";
import { useLangStore, useT } from "../src/i18n";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { QueryClient, QueryClientProvider, focusManager, onlineManager } from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import * as SplashScreen from "expo-splash-screen";
import NetInfo from "@react-native-community/netinfo";
import { AppState, Keyboard, Platform, View, type AppStateStatus } from "react-native";
/*
  Manrope вместо DM Sans, JetBrains Mono вместо DM Mono.

  У DM Sans и DM Mono в наборе только латиница. Приложение русское, поэтому
  каждое слово подменялось системным шрифтом — молча, без единой ошибки, и
  оттого незаметно. У обоих новых кириллица родная.

  Узбекских Ғ, Қ, Ҳ в Manrope нет — та же подмена, только в одной букве слова:
  «Хонқа». Они дорисованы в assets/fonts (scripts/fonts/uzbek-letters.mjs).

  В APK вшит прежний Manrope, без этих букв; новый приезжает с обновлением и
  читается при запуске. Собираете следующий APK — впишите assets/fonts в app.json
  (expo-font) вместо него: вшитый ждать не приходится.
*/
import { useFonts } from "expo-font";
import Feather from "@expo/vector-icons/Feather";
import { JetBrainsMono_400Regular } from "@expo-google-fonts/jetbrains-mono/400Regular";
import ManropeUz_400Regular from "../assets/fonts/ManropeUz_400Regular.ttf";
import ManropeUz_500Medium from "../assets/fonts/ManropeUz_500Medium.ttf";
import ManropeUz_600SemiBold from "../assets/fonts/ManropeUz_600SemiBold.ttf";
import ManropeUz_700Bold from "../assets/fonts/ManropeUz_700Bold.ttf";
import ManropeUz_800ExtraBold from "../assets/fonts/ManropeUz_800ExtraBold.ttf";
import { useAuthStore } from "../src/store/auth";
import { useOfflineStore } from "../src/store/offline";
import { useVisitQueue } from "../src/store/visit-queue";
import { useShopQueue } from "../src/store/shop-queue";
import { Typography } from "../src/theme";
import { useThemeColors, useThemeStore } from "../src/store/theme";
import { useBrandingStore } from "../src/store/branding";
import { AutoSync } from "../src/components/AutoSync";
import { DrawAgain } from "../src/components/DrawAgain";
import { ToastHost } from "../src/components/Toast";
import { ErrorBoundary } from "../src/components/ErrorBoundary";
import { OfflineBanner } from "../src/components/OfflineBanner";
import { SheetHost } from "../src/components/kit/SheetHost";
import { AskHost } from "../src/components/kit/AskHost";
import { useSheetOpen } from "../src/components/kit/sheet-store";
import { LockScreen } from "../src/components/LockScreen";
import { EngineLocator } from "../src/components/gps/EngineLocator";
import { usePushNotifications } from "../src/hooks/usePushNotifications";
import { useAutoLock } from "../src/hooks/useAutoLock";
import { CONTENT_MAX } from "../src/hooks/useContentWidth";
import { useLastPlace } from "../src/hooks/useLastPlace";
import { useSessionCheck } from "../src/hooks/useSessionCheck";
import { useSplash } from "../src/hooks/useSplash";
import { useVisitReminders } from "../src/hooks/useVisitReminders";
import { PageKey } from "../src/hooks/useWorkAtHand";
import { lookIfDue } from "../src/lib/app-update";

SplashScreen.preventAutoHideAsync().catch(() => {});

/*
  Экспорт — для теста (shop-queue-screens): он проверяет именно этот кэш, и
  без строки forgetOnPersonSwitch(queryClient) ниже падает. Экспорт не-компонента
  из раскладки: правка файла в разработке перезагрузит приложение целиком
  вместо горячей замены — для корня это без разницы.
*/
// eslint-disable-next-line react-refresh/only-export-components
export const queryClient = new QueryClient({
  defaultOptions: {
    // always: без связи запрос всё равно пробуется и честно отказывает. По умолчанию
    // он вставал бы на паузу — ни ошибки, ни данных, и экран говорил «пусто».
    queries: { retry: 1, staleTime: 60_000, gcTime: 5 * 60_000, networkMode: "always", refetchOnReconnect: true },
    mutations: { networkMode: "always" },
  },
});

/**
 * Вошёл другой человек — кэш запросов предыдущего стирается.
 *
 * Ключи вида ["myOrders"] не содержат номера человека, а кэш живёт минуты:
 * Б, вошедший вскоре после А, видел заказы, доставки, планы и магазины А, и
 * они даже не перезапрашивались, пока считались свежими. Через выбор
 * магазина Б мог оформить заказ на точку А.
 *
 * Подписка на стор, а не эффект: стирается синхронно со сменой человека,
 * до первой отрисовки под ним — эффект успел бы показать кадр с чужим.
 * Сравнивается с прежним НЕ пустым номером: тот же человек, вошедший снова
 * после 401, своё не теряет.
 */
function forgetOnPersonSwitch(client: QueryClient): () => void {
  let last = useAuthStore.getState().user?.id;
  return useAuthStore.subscribe(s => {
    const id = s.user?.id;
    if (id == null) return;
    if (last != null && id !== last) client.clear();
    last = id;
  });
}
forgetOnPersonSwitch(queryClient);

/*
  Возвращение приложения из фона — это и есть «фокус окна».

  У react-query свойство refetchOnWindowFocus включено по умолчанию, но в
  телефоне окна нет: без этой подписки оно не срабатывает никогда. Отсюда и
  бралось «открыл приложение утром — вижу вчерашние заказы»: данные
  обновлялись только при полной выгрузке из памяти.

  Подписка ставится один раз на весь запуск, вне дерева: перевешивать её на
  каждой отрисовке незачем.
*/
AppState.addEventListener("change", (status: AppStateStatus) => {
  focusManager.setFocused(status === "active");
  if (status === "active") lookIfDue();
});

/** Связь вернулась — открытый экран перечитывает своё сам. Об этом в телефоне react-query тоже не узнаёт. */
onlineManager.setEventListener(setOnline => NetInfo.addEventListener(state => setOnline(state.isConnected ?? true)));

/** То, что держится на вошедшем: уведомления, замок, сверка входа, напоминания, бренд. */
function Signed({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);

  // Register push token on auth
  usePushNotifications();
  useAutoLock();
  useSessionCheck();
  useVisitReminders();

  // Бренд арендатора известен только по токену: до входа сервер не знает, чей
  // это телефон. Поэтому запрос идёт здесь, а не при запуске приложения, —
  // и одинаково после ввода пароля, после входа по отпечатку и после
  // восстановления сессии.
  useEffect(() => {
    if (isAuthenticated) useBrandingStore.getState().refresh();
  }, [isAuthenticated]);

  return <>{children}</>;
}

/*
  Экран едет поверх прежнего, а прежний чуть отъезжает — видно, что он остался
  внизу и к нему вернутся. slide_from_right возил обе страницы целиком, как
  слайды. На iOS это и есть системный переход, время у него своё.
*/
const PUSH = Platform.OS === "android" ? "ios_from_right" : "default";
/** Страница-карточка («Новый магазин», «Рядом», отчёт) приходит снизу; на iOS так делает сама система. */
const RISE = { headerShown: false, presentation: "modal", animation: Platform.OS === "android" ? "slide_from_bottom" : "default" } as const;

/** Поиск на странице, поверх которой открыли другую, оставлял клавиатуру на ней: страница лежит под новой целиком. */
const LEFT = { blur: () => Keyboard.dismiss(), beforeRemove: () => Keyboard.dismiss() };

/** Страница знает свой номер: под ним лежит набранное на ней (hooks/useWorkAtHand). */
const numbered = ({ route, children }: { route: { key: string }; children: React.ReactElement }) => <PageKey value={route.key}>{children}</PageKey>;

/**
 * Пока открыта шторка, экран под ней не читается вслух и не ловит фокус.
 *
 * collapsable — обязательно: простой View Android не создаёт, пока у него нет
 * такого признака. Без этого каждая шторка снимала с экрана всё приложение и
 * ставила заново, уже внутрь него, а закрываясь — ещё раз.
 */
function UnderSheet({ children }: { children: React.ReactNode }) {
  const open = useSheetOpen();
  return <View collapsable={false} style={{ flex: 1 }} importantForAccessibility={open ? "no-hide-descendants" : "auto"}>{children}</View>;
}

export default function RootLayout() {
  // Корень слушает только то, что рисует: прежде каждая запись в очередь
  // заказов перерисовывала приложение от самого верха.
  const isDark = useThemeStore(s => s.isDark);
  const colors = useThemeColors();
  const t = useT();
  const known = useAuthStore(s => !s.isLoading);
  const authed = useAuthStore(s => s.isAuthenticated);
  const [dressed, setDressed] = useState(false);

  const [fontsLoaded, fontsFailed] = useFonts({
    ManropeUz_400Regular, ManropeUz_500Medium, ManropeUz_600SemiBold, ManropeUz_700Bold, ManropeUz_800ExtraBold,
    JetBrainsMono_400Regular,
    // Значки — тоже шрифт: догружаясь сами, они оставляли первый кадр с пустыми плитками.
    ...Feather.font,
  });

  useEffect(() => {
    void useAuthStore.getState().hydrate();
    void Promise.all([useThemeStore.getState().loadTheme(), useBrandingStore.getState().load(), useLangStore.getState().loadLang()]).finally(() => setDressed(true));
    void useOfflineStore.getState().load();
    void useVisitQueue.getState().load();
    void useShopQueue.getState().load();
  }, []);

  const placed = useLastPlace();
  /*
    Заставка стоит, пока неизвестно, кто вошёл, на каком языке и в какой теме:
    иначе вслед за ней мелькали пустая страница, экран входа и чужие цвета. Шрифт
    не загрузился — открываемся системным: раньше заставка не уходила никогда.
  */
  const ready = (fontsLoaded || fontsFailed != null) && dressed && known && placed;
  useSplash(ready);
  if (!ready) return null;

  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg.primary }}>
        <QueryClientProvider client={queryClient}>
          <Signed>
            <AutoSync />
            <DrawAgain />
            <EngineLocator />
            <StatusBar style={isDark ? "light" : "dark"} />
            <OfflineBanner>
            <UnderSheet>
            <View style={{ flex: 1, width: "100%", maxWidth: CONTENT_MAX, alignSelf: "center" }}>
            <Stack
              screenListeners={LEFT}
              screenLayout={numbered}
              screenOptions={{
                headerStyle: { backgroundColor: colors.bg.secondary },
                headerTintColor: colors.text.primary,
                headerTitleStyle: { fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: colors.text.primary },
                contentStyle: { backgroundColor: colors.bg.primary },
                headerShadowVisible: false,
                headerBackTitle: t("Назад", "Orqaga"),
                animation: PUSH,
              }}
            >
              {/*
                Каких страниц вошедшему не положено, тех для системы нет вовсе.
                Раньше вход ставили поверх открытого: под ним оставались вкладки
                прежнего человека, и «назад» их показывал.
              */}
              <Stack.Protected guard={!authed}>
              <Stack.Screen name="(auth)" options={{ headerShown: false }} />
              </Stack.Protected>
              <Stack.Protected guard={authed}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              {/* Новый заказ — страница, не модалка (владелец: «другая страница, где
                  агент добавляет товары»), и без системной шапки: у экрана своя —
                  «← Новый заказ», магазин, шаги. С обеими «Новый заказ» стоял
                  дважды подряд (кадр лендинга 25.09.2026). title остаётся для
                  истории навигации и чтения экрана. */}
              <Stack.Screen name="order/new" options={{ title: t("Новый заказ", "Yangi buyurtma"), headerShown: false }} />
              <Stack.Screen name="shop/new" options={RISE} />
              <Stack.Screen name="shop/[id]" options={{ headerShown: false }} />
              <Stack.Screen name="product/[id]" options={{ headerShown: false }} />
              <Stack.Screen name="order/[id]" options={{ headerShown: false }} />
              <Stack.Screen name="order/deliver" options={{ headerShown: false }} />
              <Stack.Screen name="merchandiser/visit" options={RISE} />
              {/*
                Своя шапка, поэтому системная выключена: иначе на экране
                оказались бы два заголовка друг над другом — незаявленный
                экран получает её по умолчанию.
              */}
              <Stack.Screen name="salary" options={{ headerShown: false }} />
              <Stack.Screen name="notifications" options={{ headerShown: false }} />
              <Stack.Screen name="debts" options={{ headerShown: false }} />
              <Stack.Screen name="van/index" options={{ headerShown: false }} />
              {/* Часть директора: открывается поверх его вкладок, шапки у экранов свои. */}
              <Stack.Screen name="team/[id]" options={{ headerShown: false }} />
              <Stack.Screen name="team/map" options={{ headerShown: false }} />
              <Stack.Screen name="team/plans" options={{ headerShown: false }} />
              <Stack.Screen name="team/norms" options={{ headerShown: false }} />
              <Stack.Screen name="money/salaries" options={{ headerShown: false }} />
              <Stack.Screen name="goods" options={{ headerShown: false }} />
              <Stack.Screen name="unsent" options={{ headerShown: false }} />
              <Stack.Screen name="returns" options={{ headerShown: false }} />
              <Stack.Screen name="van/sell" options={{ headerShown: false }} />
              </Stack.Protected>
            </Stack>
            </View>
            </UnderSheet>
            </OfflineBanner>
            <SheetHost />
            <AskHost />
            {/* Над шторкой: «не удалось» из неё иначе осталось бы под ней. */}
            <ToastHost />
            {/* Поверх всего: экран блокировки по простою. Ниже Stack, чтобы
                закрывать любой открытый экран, включая модальные. */}
            <LockScreen />
          </Signed>
        </QueryClientProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}
