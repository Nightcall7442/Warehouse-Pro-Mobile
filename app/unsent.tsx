/** «Не отправлено»: всё, что ещё на телефоне, — что уйдёт само и что сервер не принял. */
import React, { useState } from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { QueuedPayments } from "../src/components/debts/QueuedPayments";
import { EmptyNote } from "../src/components/kit/EmptyNote";
import { MiniButton } from "../src/components/kit/MiniButton";
import { SCREEN_END } from "../src/components/kit/sizes";
import { TopBar } from "../src/components/kit/TopBar";
import { OrderQueue } from "../src/components/orders/OrderQueue";
import { PendingShops } from "../src/components/PendingShops";
import { QueuedSales } from "../src/components/QueuedSales";
import { QueuedVisits } from "../src/components/QueuedVisits";
import { usePullRefresh } from "../src/hooks/usePullRefresh";
import { useScrollBar } from "../src/hooks/useScrollBar";
import { sendMyQueue } from "../src/hooks/useMyQueue";
import { useT } from "../src/i18n";
import { useUnsent } from "../src/lib/unsent";
import { useThemeColors } from "../src/store/theme";
import { Spacing, Typography } from "../src/theme";

export default function UnsentScreen() {
  const t = useT();
  const router = useRouter();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { y, onScroll } = useScrollBar();
  const { total, refused } = useUnsent();
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    try { await sendMyQueue(); } finally { setSending(false); }
  };
  const { control } = usePullRefresh(sendMyQueue);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Не отправлено", "Yuborilmagan")} y={y} onBack={() => router.back()} />
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: insets.bottom + SCREEN_END, gap: Spacing.lg }}>
        {total + refused === 0 ? (
          <EmptyNote icon="check-circle" tone="green" title={t("Всё отправлено", "Hammasi yuborilgan")} text={t("На телефоне ничего не ждёт отправки.", "Telefonda yuborishni kutayotgan narsa yo'q.")} />
        ) : (
          <>
            {total > 0 ? (
              <View style={{ gap: Spacing.md, paddingHorizontal: Spacing.xs }}>
                <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.secondary }}>
                  {t("Уйдёт само, как только появится связь. Телефон можно убрать.", "Aloqa paydo bo'lishi bilan o'zi yuboriladi. Telefonni qo'yib qo'ysangiz ham bo'ladi.")}
                </Text>
                <MiniButton testID="send-now" tone="solid" height={48} icon="upload-cloud" label={t("Отправить сейчас", "Hozir yuborish")} busy={sending} onPress={() => { void send(); }} />
              </View>
            ) : null}
            <OrderQueue page />
            <QueuedSales />
            <QueuedPayments />
            <QueuedVisits />
            <PendingShops page />
          </>
        )}
      </Animated.ScrollView>
    </View>
  );
}
