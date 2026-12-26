// Warehouse Pro — панель вкладок: ровная, прижата к краю, без объёма.
import { useMemo } from "react";
import { Tabs } from "expo-router";
import type { BottomTabBarProps } from "expo-router/tabs";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors } from "../../src/store/theme";
import { Typography, Spacing, Radii, TAB_BAR_HEIGHT } from "../../src/theme";
import { useAuthStore } from "../../src/store/auth";
import { tabsOf } from "../../src/lib/tabs";
import { retap } from "../../src/lib/retap";
import { CSS_EASE_OUT, SMALL_MS } from "../../src/lib/motion";
import { PressableScale } from "../../src/components/Animated";
import { InLanguage } from "../../src/components/InLanguage";
import { useT } from "../../src/i18n";
import { FitText } from "../../src/components/kit/FitText";

/*
  Открытая вкладка — значок залитый, остальные — контуром. Это видно боковым
  зрением и не держится на одном цвете: золото на тёмном и серое рядом с ним
  дальтоник не различит. Контурный значок у Ionicons — то же имя с «-outline».
*/
type IconName = "home" | "storefront" | "grid" | "receipt" | "flag" | "calendar" | "trending-up" | "cube" | "person" | "people" | "map" | "wallet" | "ellipse";

const TAB_ICONS: Record<string, IconName> = {
  index: "home",
  shops: "storefront",
  catalog: "grid",
  orders: "receipt",
  plan: "flag",
  plans: "calendar",
  targets: "trending-up",
  deliveries: "cube",
  profile: "person",
  tracking: "map",
  debtors: "wallet",
  team: "people",
  money: "wallet",
};

// Подписи — функцией от t: язык выбирают на телефоне, а не при сборке.
const tabLabels = (t: (ru: string, uz: string) => string): Record<string, string> => ({
  index: t("Главная", "Bosh sahifa"),
  shops: t("Магазины", "Do'konlar"),
  catalog: t("Каталог", "Katalog"),
  orders: t("Заказы", "Buyurtmalar"),
  plan: t("План", "Reja"),
  plans: t("Планы", "Rejalar"),
  targets: t("Нормы", "Normalar"),
  deliveries: t("Доставки", "Yetkazish"),
  profile: t("Профиль", "Profil"),
  tracking: t("Слежение", "Kuzatuv"),
  debtors: t("Долги", "Qarzlar"),
  team: t("Команда", "Jamoa"),
  money: t("Деньги", "Moliya"),
});

function CustomTabBar(props: BottomTabBarProps) {
  const t = useT();
  const TAB_LABELS = tabLabels(t);
  const { state, descriptors, navigation } = props;
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const role = useAuthStore(s => s.user?.role);

  // Агент: Главная, Магазины, Каталог, Заказы, Профиль
  // Директор: Главная, Заказы, Команда, Магазины, Деньги
  // Супервайзер: Главная, Карта, Планы, Магазины («Нормы» — из «Планов»)
  //
  // Правило вынесено в src/lib/tabs.ts и проверяется тестом: его ошибка не
  // выглядит поломкой — экран остаётся в приложении, просто до него нечем
  // дойти. Так «Слежение» с картой агентов и пропало у супервайзеров.
  const visibleRoutes = tabsOf(state.routes, role);

  /*
    На сканере панели быть не должно.

    Она рисуется один раз на весь навигатор и стоит поверх содержимого,
    занимая от нижнего края около 70 точек. Нижняя плашка сканера отбита от
    края на 32 — то есть кнопка «Заказать этот товар» лежала под панелью
    целиком. Агент наводил камеру, товар находился, а нажатие уходило в
    «Каталог» или «Заказы»: экран менялся, заказ не создавался.

    Прячем только здесь. У остальных скрытых экранов своей кнопки возврата
    нет (у «Доставок», например, только заголовок), и убрав панель там, мы
    оставили бы курьера вообще без видимой навигации. У сканера свой
    «назад» есть.
  */
  if (state.routes[state.index]?.name === "barcode") return null;

  /*
    Панель — ровная и прижата к краю, как у системных приложений: белая
    плоскость на холсте, тонкая линия сверху, иконки 22 и подписи 11.
    Плавающая «таблетка» с двойными тенями, приподнятой активной вкладкой и
    градиентной гранью читалась как чужой продукт — дёшево. Активная вкладка —
    иконка на мягкой подушке цвета бренда и подпись чернилами; остальное —
    без объёма (принцип «поверхности без объёма», см. brief §1.4).
  */
  return (
    <View style={{
      flexDirection: "row",
      backgroundColor: colors.bg.card,
      borderTopWidth: 1, borderTopColor: colors.border.subtle,
      paddingBottom: insets.bottom, paddingTop: 6, paddingHorizontal: Spacing.xs,
    }}>
      {visibleRoutes.map((route: { name: string; key: string }) => {
        const { options } = descriptors[route.key];
        const isFocused = state.index === state.routes.indexOf(route);
        const icon = TAB_ICONS[route.name] ?? "ellipse";
        const label = TAB_LABELS[route.name] ?? options.title ?? route.name;

        const onPress = () => {
          const event = navigation.emit({
            type: "tabPress",
            target: route.key,
            canPreventDefault: true,
          });
          if (event.defaultPrevented) return;
          if (isFocused) retap();
          else navigation.navigate(route.name);
        };

        return (
          <PressableScale
            key={route.key}
            onPress={onPress}
            haptic={isFocused ? "none" : "selection"}
            scaleTo={0.94}
            hitSlop={{ top: 0, bottom: 0, left: 0, right: 0 }}
            accessibilityRole="tab"
            accessibilityState={{ selected: isFocused }}
            accessibilityLabel={label}
            style={{ flex: 1, alignItems: "center", justifyContent: "center", minHeight: TAB_BAR_HEIGHT - 6 }}
          >
            <View style={{ width: 56, height: 30, alignItems: "center", justifyContent: "center" }}>
              {/* Подушка разворачивается от середины значка, а не вспыхивает целиком. */}
              <Animated.View pointerEvents="none" style={{
                position: "absolute", top: 0, bottom: 0, left: 0, right: 0, borderRadius: Radii.full, backgroundColor: colors.brand.primaryDim,
                opacity: isFocused ? 1 : 0, transform: [{ scaleX: isFocused ? 1 : 0.6 }],
                transitionProperty: ["opacity", "transform"], transitionDuration: SMALL_MS, transitionTimingFunction: CSS_EASE_OUT,
              }} />
              <Ionicons name={isFocused ? icon : `${icon}-outline`} size={22} color={isFocused ? colors.tab.active : colors.tab.inactive} />
            </View>
            {/* Поля по бокам: «Bosh sahifa» и «Buyurtmalar» на узком телефоне занимают каждая всю свою вкладку и сливались в одно слово. */}
            <FitText
              side="center"
              least={0.7}
              maxFontSizeMultiplier={1.2}
              box={{ alignSelf: "stretch", marginTop: 3, marginHorizontal: 3 }}
              style={{
                fontSize: 11,
                lineHeight: 14,
                fontFamily: isFocused ? Typography.fontSemibold : Typography.fontMedium,
                color: isFocused ? colors.text.primary : colors.tab.inactive,
              }}
            >
              {label}
            </FitText>
          </PressableScale>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const colors = useThemeColors();
  const t = useT();

  const screenOptions = useMemo(() => ({
    headerStyle: { backgroundColor: colors.bg.secondary },
    headerTintColor: colors.text.primary,
    headerTitleStyle: {
      fontFamily: Typography.fontBold,
      color: colors.text.primary,
    },
    headerShadowVisible: false,
  }), [colors.bg.secondary, colors.text.primary]);

  return (
    <Tabs
      // «Назад» — туда, откуда пришли. По умолчанию возвращало на главную: из
      // «Долгов», открытых с «Магазинов», человек попадал не туда.
      backBehavior="history"
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={screenOptions}
      screenLayout={({ route, children }) => <InLanguage screen={route.name}>{children}</InLanguage>}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t("Главная", "Bosh sahifa"), headerShown: false }}
      />
      <Tabs.Screen name="tracking" options={{ title: t("Карта", "Xarita"), headerShown: false }} />
      <Tabs.Screen
        name="shops"
        options={{ title: t("Магазины", "Do'konlar"), headerShown: false }}
      />
      <Tabs.Screen
        name="catalog"
        options={{ title: t("Каталог", "Katalog"), headerShown: false }}
      />
      <Tabs.Screen name="orders" options={{ title: t("Заказы", "Buyurtmalar"), headerShown: false }} />
      <Tabs.Screen
        name="plan"
        options={{ title: t("План", "Reja"), headerShown: false }}
      />
      <Tabs.Screen
        name="plans"
        options={{ title: t("Планы", "Rejalar"), headerShown: false }}
      />
      <Tabs.Screen
        name="targets"
        options={{ title: t("Нормы", "Normalar"), headerShown: false }}
      />
      <Tabs.Screen
        name="deliveries"
        options={{ title: t("Доставки", "Yetkazish"), headerShown: false }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: t("Профиль", "Profil"), headerShown: false }}
      />
      <Tabs.Screen
        name="debtors"
        options={{ title: t("Долги", "Qarzlar"), headerShown: false }}
      />
      <Tabs.Screen name="team" options={{ title: t("Команда", "Jamoa"), headerShown: false }} />
      <Tabs.Screen name="money" options={{ title: t("Деньги", "Moliya"), headerShown: false }} />
      {/* Скрытые экраны рисуют свою шапку — навигатор свою не показывает: иначе на iOS две шапки, а у gps в ней имя маршрута. */}
      <Tabs.Screen name="gps" options={{ title: t("Геолокация", "Geolokatsiya"), tabBarButton: () => null, headerShown: false }} />
      <Tabs.Screen name="barcode" options={{ title: t("Сканер", "Skaner"), tabBarButton: () => null, headerShown: false }} />
    </Tabs>
  );
}
