/** Заказ уже возили и не довезли: когда, кто и почему. Без этого агент узнаёт причину звонком курьеру. */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { OrderDetail } from "../../api";
import { useLang, useT } from "../../i18n";
import { whenAt } from "../../lib/dates";
import { dots } from "../../lib/text";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { Card } from "../ui";

export function DeliveryFailures({ failures }: { failures: OrderDetail["deliveryFailures"] }) {
  const colors = useThemeColors();
  const t = useT();
  const lang = useLang();
  // Сервер постарше поля не присылает — тогда и сказать нечего.
  if (!failures?.length) return null;
  return (
    <Card style={{ marginBottom: Spacing.sm, gap: Spacing.sm }}>
      <View testID="order-failures" style={{ gap: Spacing.sm }}>
        {failures.map(f => (
          <View key={f.id} style={{ flexDirection: "row", gap: 10 }}>
            <Feather name="alert-triangle" size={15} color={colors.status.warning} style={{ marginTop: 2 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, color: colors.text.primary }}>
                {t("Не довезли", "Yetkazilmadi")}{f.reason ? `: ${f.reason}` : ""}
              </Text>
              <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.text.tertiary, marginTop: 2 }}>
                {dots(whenAt(f.at, lang), f.courierName)}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}
