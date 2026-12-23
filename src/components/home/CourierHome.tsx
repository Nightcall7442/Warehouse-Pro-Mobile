// Warehouse Pro — «Мой день» курьера: сколько довёз, что осталось, сколько сдать.
import React from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getCourierKpi, listMyDeliveries } from "../../api";
import { useAuthStore } from "../../store/auth";
import { useThemeColors } from "../../store/theme";
import { useT } from "../../i18n";
import { Typography } from "../../theme";
import { deliveryStatusLabel } from "../../lib/order-status";
import { ShimmerSkeleton } from "../Animated";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, IconTile, Row, RowsSkeleton, SectionHead, StatePill, type StateTone } from "../kit/Group";
import type { Tone } from "../kit/tone";
import { HomeScroll } from "./HomeScroll";
import { MainButton } from "./MainButton";
import { MoneyRows } from "./MoneyRows";
import { MONEY_KEYS } from "./money-keys";
import { Plate, PlateBar, PlateWell } from "./Plate";
import { usePlateText } from "./plate-text";

const KEYS = [["myDeliveries"], ["courierKpi", "today"], ["notificationCounts"], ["announcements"], ...MONEY_KEYS];

/** Знак и цвет состояния доставки; слово — из общего словаря. */
const LOOK: Record<string, { icon: React.ComponentProps<typeof IconTile>["icon"]; tone: Tone; pill: StateTone }> = {
  not_assigned: { icon: "clock", tone: "purple", pill: "muted" },
  assigned: { icon: "package", tone: "blue", pill: "info" },
  out_for_delivery: { icon: "truck", tone: "amber", pill: "warning" },
  delivered: { icon: "check-circle", tone: "green", pill: "success" },
  failed: { icon: "x-circle", tone: "red", pill: "danger" },
};
// Незнакомое состояние показывается своим кодом, а не «Назначен».
const UNKNOWN = { icon: "help-circle", tone: "purple", pill: "muted" } as const;

const SHOWN = 5;

export function CourierHome() {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const role = useAuthStore(s => s.user?.role);
  const { small, big } = usePlateText();
  const { data: deliveries, isLoading, isError } = useQuery({ queryKey: ["myDeliveries"], queryFn: () => listMyDeliveries(), retry: false });
  const { data: todayKpi } = useQuery({ queryKey: ["courierKpi", "today"], queryFn: () => getCourierKpi("today"), retry: false });

  const assigned = (deliveries ?? []).filter(d => d.deliveryStatus === "assigned").length;
  const inTransit = (deliveries ?? []).filter(d => d.deliveryStatus === "out_for_delivery").length;
  // Список отдаёт только не довезённое — «Доставлено» из него было нулём весь
  // день. Довезённое за сегодня считает сервер (kpi.courierKpi, период today).
  const delivered = todayKpi?.delivered ?? 0;
  const total = assigned + inTransit + delivered;
  const failed = isError && !deliveries;
  const open = () => router.push("/(tabs)/deliveries");

  return (
    <HomeScroll title={t("Мой день", "Mening kunim")} keys={KEYS}>
      <Plate wells={<>
        <PlateWell label={t("Ожидают", "Kutilmoqda")} value={deliveries ? String(assigned) : "—"} onPress={open} />
        <PlateWell label={t("В пути", "Yo'lda")} value={deliveries ? String(inTransit) : "—"} onPress={open} />
      </>}>
        <Text style={small}>{t("Доставлено сегодня", "Bugun yetkazildi")}</Text>
        {isLoading ? <ShimmerSkeleton width={140} height={30} radius={8} style={{ marginTop: 8, marginBottom: 4 }} /> : failed ? (
          <>
            <Text style={[big, { fontSize: 32, lineHeight: 40 }]}>—</Text>
            <Text style={small}>{t("Нет связи — потяните вниз, чтобы обновить", "Aloqa yo'q — yangilash uchun pastga torting")}</Text>
          </>
        ) : (
          <>
            <Text style={[big, { fontSize: 33, lineHeight: 41 }]}>
              {delivered}<Text style={{ fontFamily: Typography.fontSemibold, fontSize: 17, letterSpacing: 0, color: colors.hero.inkSoft }}>{t(` из ${total}`, ` / ${total}`)}</Text>
            </Text>
            <View style={{ marginTop: 8, marginBottom: 8 }}><PlateBar height={6} share={total > 0 ? delivered / total : 0} /></View>
            <Text style={small}>
              {total === 0 ? t("Нет заказов на сегодня", "Bugunga buyurtma yo'q") : delivered === total ? t("Все доставлены!", "Hammasi yetkazildi!") : t(`Осталось ${total - delivered}`, `${total - delivered} ta qoldi`)}
            </Text>
          </>
        )}
      </Plate>
      <MainButton icon="truck" label={t("Доставки", "Yetkazish")} onPress={open} />
      <MoneyRows role={role} />
      <View>
        <SectionHead title={t("Что везти", "Yetkaziladi")} count={deliveries?.length ? String(deliveries.length) : undefined} action={t("Все", "Hammasi")} onAction={open} />
        {isLoading ? <RowsSkeleton count={3} /> : failed ? (
          <Group>
            <EmptyNote compact icon="wifi-off" tone="amber" title={t("Не удалось загрузить доставки", "Yetkazishlar yuklanmadi")}
              text={t("Это сбой связи, а не пустой день. Потяните вниз, чтобы обновить.", "Bu aloqa uzilishi, kun bo'sh emas. Yangilash uchun pastga torting.")} />
          </Group>
        ) : !deliveries?.length ? (
          <Group><EmptyNote compact icon="truck" title={t("Доставок пока нет", "Hali yetkazish yo'q")} /></Group>
        ) : (
          <Group>
            {deliveries.slice(0, SHOWN).map(d => {
              const look = LOOK[d.deliveryStatus] ?? UNKNOWN;
              return <Row key={d.id} lead={<IconTile icon={look.icon} tone={look.tone} />} title={d.shopName ?? d.orderNumber} subtitle={d.shopAddress || d.orderNumber}
                side={<StatePill label={deliveryStatusLabel(d.deliveryStatus)} tone={look.pill} />} onPress={open} />;
            })}
          </Group>
        )}
      </View>
    </HomeScroll>
  );
}
