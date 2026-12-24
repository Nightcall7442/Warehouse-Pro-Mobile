/** Команда — вкладка директора: агенты, курьеры и все сотрудники с телефоном. */
import React, { useRef, useState } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import { Redirect, useRouter } from "expo-router";
import { AgentsPart } from "../../src/components/director/AgentsPart";
import { CouriersPart } from "../../src/components/director/CouriersPart";
import { EveryonePart } from "../../src/components/director/EveryonePart";
import { Segmented } from "../../src/components/kit/Segmented";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { BarButton, TopBar } from "../../src/components/kit/TopBar";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useScrollTopOnChange } from "../../src/hooks/useScrollTopOnChange";
import { useScrollTopOnFocus } from "../../src/hooks/useScrollTopOnFocus";
import { useT } from "../../src/i18n";
import { isTabVisible } from "../../src/lib/tabs";
import { useAuthStore } from "../../src/store/auth";
import { useThemeColors } from "../../src/store/theme";
import { Spacing } from "../../src/theme";

type Who = "agents" | "couriers" | "all";
const KEYS = [["employees"], ["teamDay"], ["supervisorPlans"], ["agentLocations"], ["teamAgents"], ["teamCouriers"], ["planForecast"]];

export default function TeamScreen() {
  const role = useAuthStore(s => s.user?.role);
  // Роль ещё не прочитана — ждём; чужая — сервер откажет, показывать нечего.
  if (!role) return null;
  return isTabVisible("team", role) ? <Team /> : <Redirect href="/" />;
}

function Team() {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const scrollRef = useRef<Animated.ScrollView>(null);
  const { y, onScroll } = useScrollBar();
  const [who, setWho] = useState<Who>("agents");
  const { control } = usePullQueries(KEYS);
  useScrollTopOnFocus(scrollRef);
  useScrollTopOnChange(scrollRef, [who]);
  useRefreshOnFocus(KEYS);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Команда", "Jamoa")} y={y} right={<>
        <BarButton icon="calendar" label={t("Планы визитов", "Tashrif rejalari")} onPress={() => router.push("/team/plans")} />
        <BarButton icon="map" label={t("Карта", "Xarita")} onPress={() => router.push("/team/map")} />
      </>}>
        <View style={{ paddingHorizontal: Spacing.lg, paddingBottom: 10 }}>
          <Segmented testID="team-who" label={t("Кого показать", "Kimni ko'rsatish")} value={who} onChange={setWho} items={[
            { key: "agents", label: t("Агенты", "Agentlar") }, { key: "couriers", label: t("Курьеры", "Kuryerlar") }, { key: "all", label: t("Все", "Hammasi") },
          ]} />
        </View>
      </TopBar>
      <Animated.ScrollView ref={scrollRef} onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: SCREEN_END }}>
        {who === "agents" ? <AgentsPart /> : who === "couriers" ? <CouriersPart /> : <EveryonePart />}
      </Animated.ScrollView>
    </View>
  );
}
