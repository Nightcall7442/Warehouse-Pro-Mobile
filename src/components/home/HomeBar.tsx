/** Верх главной — один на агента, начальника и курьера: имя экрана, уведомления, профиль. */
import React from "react";
import { Image, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import type { SharedValue } from "react-native-reanimated";
import { getNotificationCounts } from "../../api";
import { useHour, useToday } from "../../hooks/useToday";
import { useAuthStore } from "../../store/auth";
import { useThemeColors } from "../../store/theme";
import { useLang, useT } from "../../i18n";
import { Typography } from "../../theme";
import { dayLong } from "../../lib/dates";
import { dayDate } from "../../lib/team-plans";
import { PressableScale } from "../Animated";
import { BarButton, TopBar } from "../kit/TopBar";

/**
 * Колокол с числом непрочитанных.
 *
 * Толчок на телефон — сигнал, а не запись: смахнул с экрана блокировки, и
 * узнать было неоткуда. Счётчик стоит на главной, потому что сюда человек
 * попадает всегда, а в профиль заходит редко.
 *
 * Одно число отдельным лёгким запросом. Не пришло — значка просто не будет:
 * главная не про уведомления, и ронять её из-за них нельзя.
 */
function NotificationBell() {
  const router = useRouter();
  const t = useT();
  const { data } = useQuery({
    queryKey: ["notificationCounts"],
    queryFn: getNotificationCounts,
    retry: false,
  });
  return <BarButton icon="bell" label={t("Уведомления", "Bildirishnomalar")} badge={data?.unread ?? 0} onPress={() => router.push("/notifications")} />;
}

function Avatar() {
  const router = useRouter();
  const colors = useThemeColors();
  const t = useT();
  const user = useAuthStore(s => s.user);
  const initials = (user?.name ?? user?.email ?? "?").split(" ").filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join("");
  return (
    <PressableScale onPress={() => router.push("/profile")} accessibilityLabel={t("Профиль", "Profil")} hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
      style={{ width: 40, height: 40, borderRadius: 20, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: colors.brand.primaryDim }}>
      {user?.avatar
        ? <Image source={{ uri: user.avatar }} style={{ width: 40, height: 40 }} />
        : <Text maxFontSizeMultiplier={1} style={{ fontFamily: Typography.fontBold, fontSize: 15, color: colors.accent.primary }}>{initials}</Text>}
    </PressableScale>
  );
}

export function HomeBar({ title, y }: { title: string; y: SharedValue<number> }) {
  return <TopBar title={title} y={y} right={<><NotificationBell /><Avatar /></>} />;
}

/** «Добрый вечер, Рустам · среда, 23 декабря» — первая строка, уходит вместе со списком. */
export function Hello() {
  const colors = useThemeColors();
  const t = useT();
  const lang = useLang();
  const user = useAuthStore(s => s.user);
  const today = useToday();
  const hour = useHour();
  // До пяти утра — ещё вечер: «Доброе утро» в час ночи читалось ошибкой часов.
  const greeting = hour < 5 || hour >= 18 ? t("Добрый вечер", "Xayrli kech") : hour < 12 ? t("Доброе утро", "Xayrli tong") : t("Добрый день", "Xayrli kun");
  const name = (user?.name ?? "").trim().split(" ")[0];
  return (
    <View style={{ marginTop: -2 }}>
      <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary }}>
        {name ? `${greeting}, ${name}` : greeting}<Text style={{ color: colors.text.tertiary }}>{` · ${dayLong(dayDate(today), lang)}`}</Text>
      </Text>
    </View>
  );
}
