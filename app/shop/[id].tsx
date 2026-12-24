// Warehouse Pro — карточка магазина: сама карточка и её правка страницей поверх.
import React, { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { ShimmerSkeleton } from "../../src/components/Animated";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { StepLayer } from "../../src/components/kit/StepLayer";
import { TopBar } from "../../src/components/kit/TopBar";
import { ShopEdit } from "../../src/components/shop/ShopEdit";
import { ShopPage } from "../../src/components/shop/ShopPage";
import { useShopCard } from "../../src/hooks/useShopCard";
import { useSwipeBack } from "../../src/hooks/useSwipeBack";
import { useT } from "../../src/i18n";
import { errorText } from "../../src/lib/error-text";
import { isOffice } from "../../src/lib/tabs";
import { useAuthStore } from "../../src/store/auth";
import { useThemeColors } from "../../src/store/theme";
import { Radii, Spacing } from "../../src/theme";

export default function ShopScreen() {
  const t = useT();
  const colors = useThemeColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const role = useAuthStore(s => s.user?.role);
  const { shop, full, failed, error, staleAt, refetch } = useShopCard(Number(id));
  const [mode, setMode] = useState<"card" | "edit" | "back">("card");
  const editing = mode === "edit" && full !== null;
  // Смахнуть в правке — потерять набранное вместе со всей карточкой.
  useSwipeBack(!editing);

  if (!shop) return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={shop === undefined && !failed ? "" : t("Магазин", "Do'kon")} onBack={() => router.back()} />
      {shop === undefined && !failed ? (
        <View testID="shop-loading" style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, gap: Spacing.lg }}>
          <View style={{ flexDirection: "row", gap: Spacing.base }}>
            <ShimmerSkeleton width={64} height={64} radius={20} />
            <View style={{ flex: 1, gap: 9, paddingTop: 6 }}><ShimmerSkeleton width="70%" height={22} radius={8} /><ShimmerSkeleton width="50%" height={14} radius={6} /></View>
          </View>
          <ShimmerSkeleton height={132} radius={Radii.xl} />
          <ShimmerSkeleton height={76} radius={Radii.xl} />
          <ShimmerSkeleton height={210} radius={Radii.xl} />
        </View>
      ) : (
        <EmptyNote icon={failed ? "wifi-off" : "search"} tone={failed ? "red" : "brand"}
          title={failed ? t("Карточка не открылась", "Karta ochilmadi") : t("Магазин не найден", "Do'kon topilmadi")}
          text={failed ? errorText(error) : t("Его могли убрать из справочника.", "U ro'yxatdan olib tashlangan bo'lishi mumkin.")}
          action={failed ? t("Повторить", "Qayta urinish") : t("Назад", "Orqaga")} onAction={() => { if (failed) void refetch(); else router.back(); }} />
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <StepLayer testID="shop-card" top={!editing} dir={mode === "back" ? -1 : 0}>
        {/* Правит любой, кто открыл: название, телефон и адрес агент видит на месте первым (решение 27.09.2026). */}
        <ShopPage shop={shop} role={role} staleAt={staleAt} refetch={refetch} onEdit={full ? () => setMode("edit") : undefined} />
      </StepLayer>
      {editing ? (
        <StepLayer testID="shop-editing" top dir={1}>
          <ShopEdit shop={full} office={role === "supervisor" || isOffice(role)} onClose={() => setMode("back")} />
        </StepLayer>
      ) : null}
    </View>
  );
}
