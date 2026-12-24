/** «Поделиться геолокацией» и чем это кончилось. */
import { ActivityIndicator, Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { Shared } from "../../hooks/useGps";
import { useT } from "../../i18n";
import { sharedWords } from "../../lib/gps-words";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing, Typography } from "../../theme";
import { Group } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { Button } from "../ui";

function Accuracy({ metres }: { metres: number }) {
  const t = useT();
  const colors = useThemeColors();
  const [level, color, word] =
    metres < 10 ? [4, colors.status.success, t("отличная", "a'lo")] as const
    : metres < 50 ? [3, colors.status.info, t("хорошая", "yaxshi")] as const
    : metres < 200 ? [2, colors.status.warning, t("средняя", "o'rtacha")] as const
    : [1, colors.status.danger, t("слабая", "past")] as const;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {[1, 2, 3, 4].map(i => <View key={i} style={{ width: 6, height: 12, borderRadius: 3, backgroundColor: i <= level ? color : colors.border.default }} />)}
      <Text style={{ marginLeft: 4, fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.secondary }}>
        {t(`точность ${word}, ±${Math.round(metres)} м`, `aniqlik ${word}, ±${Math.round(metres)} m`)}
      </Text>
    </View>
  );
}

const SIGN = { success: "check", warning: "clock", danger: "alert-triangle", default: "navigation" } as const;

export function ShareCard({ shared, onShare }: { shared: Shared; onShare: () => void }) {
  const t = useT();
  const colors = useThemeColors();
  const looking = shared.state === "looking";
  const said = sharedWords(shared, t);
  const calm = said.tone === "default";
  const ink = calm ? colors.accent.primary : colors.status[`${said.tone as "success"}Ink`];
  return (
    <Group>
      <View style={{ alignItems: "center", gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.xl, paddingBottom: Spacing.lg }}>
        <View style={{ width: 64, height: 64, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", marginBottom: Spacing.xs, backgroundColor: calm ? colors.brand.primaryDim : colors.status[`${said.tone as "success"}Dim`] }}>
          {looking ? <ActivityIndicator color={colors.accent.primary} /> : <Feather name={SIGN[said.tone]} size={26} color={ink} />}
        </View>
        <Text testID="gps-said" accessibilityLiveRegion="polite" style={{ textAlign: "center", fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, lineHeight: 21, color: calm ? colors.text.primary : ink }}>{said.title}</Text>
        {said.text ? <Text style={{ textAlign: "center", fontFamily: Typography.fontRegular, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary }}>{said.text}</Text> : null}
        {"point" in shared ? <Accuracy metres={shared.point.accuracy} /> : null}
        {said.fix ? <MiniButton label={said.fix.label} icon="settings" onPress={said.fix.run} /> : null}
        <View style={{ alignSelf: "stretch", marginTop: Spacing.sm }}>
          <Button variant="primary" size="lg" fullWidth icon={looking ? undefined : "map-pin"} loading={looking} onPress={onShare} disabled={looking}>
            {looking ? t("Определяем…", "Aniqlanmoqda…") : t("Поделиться геолокацией", "Joylashuvni yuborish")}
          </Button>
        </View>
      </View>
    </Group>
  );
}
