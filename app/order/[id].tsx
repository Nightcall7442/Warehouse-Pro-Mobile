// Warehouse Pro — карточка заказа: сама карточка и правка состава страницей поверх.
import React, { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ShimmerSkeleton } from "../../src/components/Animated";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { RowsSkeleton } from "../../src/components/kit/Group";
import { StepLayer } from "../../src/components/kit/StepLayer";
import { TopBar } from "../../src/components/kit/TopBar";
import { OrderEdit } from "../../src/components/order/edit/OrderEdit";
import { OrderPage } from "../../src/components/order/OrderPage";
import { useOrderCard } from "../../src/hooks/useOrderCard";
import { useSwipeBack } from "../../src/hooks/useSwipeBack";
import { useT } from "../../src/i18n";
import { isOffice } from "../../src/lib/tabs";
import { useAuthStore } from "../../src/store/auth";
import { useThemeColors } from "../../src/store/theme";
import { Radii, Spacing } from "../../src/theme";

export default function OrderScreen() {
  const t = useT();
  const colors = useThemeColors();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const role = useAuthStore(s => s.user?.role);
  const { full, head, gone, offline, staleAt, refetch, refresh } = useOrderCard(Number(id));
  const [mode, setMode] = useState<"card" | "edit" | "back">("card");
  const editing = mode === "edit" && full !== null;
  // Смахнуть в правке — потерять набранное вместе со всей карточкой.
  useSwipeBack(!editing);

  if (!head) return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={gone || offline ? t("Заказ", "Buyurtma") : ""} onBack={() => router.back()} />
      {gone ? (
        <EmptyNote icon="search" title={t("Заказ не найден", "Buyurtma topilmadi")} text={t("Возможно, он был удалён или у вас нет доступа.", "Ehtimol, u o'chirilgan yoki sizga ruxsat yo'q.")} action={t("Назад к заказам", "Buyurtmalarga qaytish")} onAction={() => router.back()} />
      ) : offline ? (
        <EmptyNote icon="wifi-off" tone="red" title={t("Заказ не загрузился", "Buyurtma yuklanmadi")} text={t("Нет связи с сервером. Заказ на месте — попробуйте ещё раз.", "Server bilan aloqa yo'q. Buyurtma joyida — yana urinib ko'ring.")} action={t("Повторить", "Qayta urinish")} onAction={() => { void refetch(); }} />
      ) : (
        <View testID="order-loading" style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, gap: Spacing.lg }}>
          <ShimmerSkeleton height={132} radius={Radii.xl} />
          <ShimmerSkeleton height={76} radius={Radii.xl} />
          <RowsSkeleton count={1} />
          <RowsSkeleton lead={48} />
        </View>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <StepLayer testID="order-card" top={!editing} dir={mode === "back" ? -1 : 0}>
        <OrderPage head={head} full={full} offline={offline} staleAt={staleAt} refetch={refetch} refresh={refresh} role={role} onEdit={() => setMode("edit")} />
      </StepLayer>
      {editing ? (
        <StepLayer testID="order-editing" top dir={1}>
          <OrderEdit order={full} office={isOffice(role)} refresh={refresh} onClose={() => setMode("back")} />
        </StepLayer>
      ) : null}
    </View>
  );
}
