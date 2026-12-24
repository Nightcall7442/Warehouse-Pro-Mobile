// Warehouse Pro — «Геолокация»: отправить, где я, и включить слежение
import { useState } from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import Feather from "@expo/vector-icons/Feather";
import { PhoneCare } from "../../src/components/gps/PhoneCare";
import { ShareCard } from "../../src/components/gps/ShareCard";
import { TrackCard } from "../../src/components/gps/TrackCard";
import { TopBar } from "../../src/components/kit/TopBar";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { LocationDisclosure } from "../../src/components/LocationDisclosure";
import { useGps } from "../../src/hooks/useGps";
import { usePullRefresh } from "../../src/hooks/usePullRefresh";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useT } from "../../src/i18n";
import { useThemeColors } from "../../src/store/theme";
import { Spacing, Typography } from "../../src/theme";

export default function GpsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const t = useT();
  const { y, onScroll } = useScrollBar();
  const { wants, status, shared, waiting, lastAt, share, turn } = useGps();
  const { control } = usePullRefresh(share);
  const [askConsent, setAskConsent] = useState(false);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Геолокация", "Geolokatsiya")} y={y} onBack={() => router.back()} />
      <Animated.ScrollView
        onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: Spacing.lg, paddingTop: Spacing.xs, paddingHorizontal: Spacing.lg, paddingBottom: SCREEN_END }}
      >
        <ShareCard shared={shared} onShare={share} />
        <TrackCard wants={wants} status={status} waiting={waiting} lastAt={lastAt} onAsk={() => setAskConsent(true)} onStop={() => { void turn(false); }} />
        {wants ? <PhoneCare /> : null}
        <View style={{ flexDirection: "row", gap: Spacing.sm, paddingHorizontal: Spacing.xs }}>
          <Feather name="eye" size={16} color={colors.text.tertiary} style={{ marginTop: 2 }} />
          <Text style={{ flex: 1, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 19, color: colors.text.secondary }}>
            {t("Точки видят супервайзер и руководитель на карте. По ним подтверждаются визиты: были ли вы у магазина. При визите точка уходит сама.", "Nuqtalarni supervayzer va rahbar xaritada ko'radi. Ular bilan tashriflar tasdiqlanadi: do'kon oldida bo'lganmisiz. Tashrifda nuqta o'zi ketadi.")}
          </Text>
        </View>
      </Animated.ScrollView>

      <LocationDisclosure
        visible={askConsent}
        onAccept={() => { setAskConsent(false); void turn(true); }}
        // Отказ ничего не включает и ни к чему не ведёт.
        onDecline={() => setAskConsent(false)}
      />
    </View>
  );
}
