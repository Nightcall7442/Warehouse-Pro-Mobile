import { View, Text } from "react-native";
import { useRouter } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useT } from "../i18n";
import { getMyVans, getVanStatus } from "../api";
import { formatMoney } from "../store/branding";
import { Typography, Spacing, Radii, soft } from "../theme";
import { useThemeColors, useThemeStore } from "../store/theme";
import { FadeInItem, PressableScale } from "./Animated";

/*
  «Моя машина» на главной — только водителю машины и только когда ван-селлинг
  включён в настройках фирмы. Остальным карточки нет.
*/
export function VanCard({ delay = 170 }: { delay?: number }) {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const { isDark } = useThemeStore();
  const status = useQuery({ queryKey: ["van", "status"], queryFn: getVanStatus, retry: false, staleTime: 300_000 });
  const enabled = status.data?.enabled === true;
  const vans = useQuery({ queryKey: ["van", "list"], queryFn: getMyVans, retry: false, enabled });
  const van = vans.data?.[0];
  if (!enabled || !van) return null;
  return (
    <FadeInItem delay={delay}>
      <PressableScale onPress={() => router.push("/van")} haptic="light">
        <View style={{ backgroundColor: colors.bg.card, borderRadius: Radii.xl, padding: Spacing.lg, marginBottom: Spacing.lg, ...soft(isDark).raised, flexDirection: "row", alignItems: "center", gap: Spacing.md }} testID="home-van-card">
          <View style={{ width: 40, height: 40, borderRadius: Radii.md, backgroundColor: colors.brand.primaryDim, alignItems: "center", justifyContent: "center" }}>
            <Feather name="truck" size={18} color={colors.brand.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.xs, letterSpacing: 0.6, color: colors.brand.primary }}>{t("МОЯ МАШИНА", "MENING MASHINAM")} · {van.name.toUpperCase()}</Text>
            <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary, marginTop: 2 }}>
              {van.units > 0 ? formatMoney(van.value) + " · " + van.items + " " + t("поз.", "poz.") : t("Пусто — ждёт загрузки", "Bo'sh — yuklashni kutmoqda")}
            </Text>
          </View>
          <Feather name="chevron-right" size={16} color={colors.text.tertiary} />
        </View>
      </PressableScale>
    </FadeInItem>
  );
}
