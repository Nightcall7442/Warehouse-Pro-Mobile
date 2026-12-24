/**
 * Профиль: кто вошёл, деньги, телефон, аккаунт, выход.
 *
 * Для агента, курьера, мерчандайзера и оператора это вкладка; директор и
 * супервайзер открывают её лицом в углу главной — у них сверху стрелка назад.
 */
import React, { useRef } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Group, IconTile, Row, SectionHead } from "../../src/components/kit/Group";
import { MiniButton } from "../../src/components/kit/MiniButton";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { TopBar } from "../../src/components/kit/TopBar";
import { MonthlyPlanCard } from "../../src/components/MonthlyPlanCard";
import { AccountGroup } from "../../src/components/profile/AccountGroup";
import { PersonCard } from "../../src/components/profile/PersonCard";
import { PhoneGroup } from "../../src/components/profile/PhoneGroup";
import { usePullRefresh } from "../../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useScrollTopOnFocus } from "../../src/hooks/useScrollTopOnFocus";
import { useT } from "../../src/i18n";
import { confirmSignOut } from "../../src/lib/sign-out";
import { isTabVisible, walksVisits } from "../../src/lib/tabs";
import { checkSession, useAuthStore } from "../../src/store/auth";
import { useBrandingStore } from "../../src/store/branding";
import { useThemeColors } from "../../src/store/theme";
import { Spacing } from "../../src/theme";

/** Единственная цифра этой вкладки — норма месяца. */
const KEYS = [["myQuota"]];

export default function ProfileScreen() {
  const t = useT();
  const router = useRouter();
  const qc = useQueryClient();
  const colors = useThemeColors();
  const user = useAuthStore(s => s.user);
  const logout = useAuthStore(s => s.logout);
  const scrollRef = useRef<Animated.ScrollView>(null);
  const { y, onScroll } = useScrollBar();
  useScrollTopOnFocus(scrollRef);
  useRefreshOnFocus(KEYS);
  // Потянул — перечитывается всё, что здесь видно: имя, фото и роль, название и знак организации, норма.
  const { control } = usePullRefresh(() => Promise.all([
    checkSession(), useBrandingStore.getState().refresh(), qc.refetchQueries({ queryKey: KEYS[0], type: "active" }),
  ]));

  const isAgent = user?.role === "agent";
  // Директору зарплату не начисляют; остальным выдачу подтверждать негде больше.
  const isPaid = !!user && user.role !== "ceo";
  const under = (text: string) => ({ text, color: colors.text.secondary, lines: 2 });

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Профиль", "Profil")} y={y} onBack={isTabVisible("profile", user?.role) ? undefined : () => router.back()} />
      <Animated.ScrollView
        ref={scrollRef} onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: SCREEN_END, gap: Spacing.lg }}
      >
        <PersonCard />
        {/* Норму месяца ставят тем, кто ходит по магазинам; у остальных «не назначена» была бы шумом. */}
        {walksVisits(user?.role) ? <MonthlyPlanCard /> : null}
        {isPaid && (
          <View>
            <SectionHead title={t("Деньги", "Pul")} />
            <Group testID="profile-money">
              <Row testID="profile-salary" lead={<IconTile icon="credit-card" tone="pink" size={36} />} title={t("Моя зарплата", "Mening oyligim")} note={under(t("Начислено, выдано, остаток", "Hisoblangan, berilgan, qoldiq"))} chevron onPress={() => router.push("/salary")} />
              {isAgent && (
                <Row testID="profile-debts" lead={<IconTile icon="alert-circle" tone="red" size={36} />} title={t("Мои долги", "Mening qarzlarim")} note={under(t("К кому идти за деньгами", "Pul yig'ish uchun kimga borish"))} chevron onPress={() => router.push("/debts")} />
              )}
            </Group>
          </View>
        )}
        <PhoneGroup />
        <AccountGroup />
        <Group testID="profile-version">
          <Row lead={<IconTile icon="info" tone="purple" size={36} />} title={t("Версия приложения", "Ilova versiyasi") + " " + (Constants.expoConfig?.version ?? "—")}
            note={under(t("Назовите её, если обратитесь за помощью", "Yordam so'rasangiz, shuni ayting"))} />
        </Group>
        <MiniButton testID="profile-sign-out" tone="danger" height={50} icon="log-out" label={t("Выйти из аккаунта", "Hisobdan chiqish")} onPress={() => confirmSignOut(() => { void logout(); })} />
      </Animated.ScrollView>
    </View>
  );
}
