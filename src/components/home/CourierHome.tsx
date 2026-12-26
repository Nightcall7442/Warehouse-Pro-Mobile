// Warehouse Pro — «Мой день» курьера: сколько довёз, что осталось, сколько сдать.
import React from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getCourierKpi } from "../../api";
import { useRoute } from "../../hooks/useRoute";
import { useToday } from "../../hooks/useToday";
import { useAuthStore } from "../../store/auth";
import { useThemeColors } from "../../store/theme";
import { useT } from "../../i18n";
import { Spacing, Typography } from "../../theme";
import { localDay } from "../../lib/dates";
import { deliveryStatusLabel } from "../../lib/order-status";
import { courierDay } from "../../lib/route";
import { ShimmerSkeleton } from "../Animated";
import { StaleNote } from "../StaleNote";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, IconTile, Row, RowsSkeleton, SectionHead, StatePill } from "../kit/Group";
import type { StateTone, Tone } from "../kit/tone";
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
const REFUSED = { icon: "alert-circle", tone: "red", pill: "danger" } as const;

const SHOWN = 5;

export function CourierHome() {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const role = useAuthStore(s => s.user?.role);
  const { small, big } = usePlateText();
  const route = useRoute();
  const { orders, toTake, onWay, loading, failed, staleAt } = route;
  const today = useToday();
  // Число — в ключе: вчерашний счёт сервера сегодняшним не покажем.
  const { data: todayKpi } = useQuery({ queryKey: ["courierKpi", "today", today], queryFn: () => getCourierKpi("today"), retry: false });
  // Рейс — только то, что не довезено: «Доставлено» из него было нулём весь
  // день. Довезённое считает сервер (kpi.courierKpi, период today).
  const { left, delivered, total } = courierDay(route, todayKpi?.delivered ?? 0, at => localDay(at) === today);
  const open = () => router.push("/(tabs)/deliveries");

  return (
    <HomeScroll title={t("Мой день", "Mening kunim")} keys={KEYS}>
      <Plate wells={<>
        <PlateWell label={t("Ожидают", "Kutilmoqda")} value={orders ? String(toTake.length) : "—"} onPress={open} />
        <PlateWell label={t("В пути", "Yo'lda")} value={orders ? String(onWay.length) : "—"} onPress={open} />
      </>}>
        <Text style={small}>{t("Доставлено сегодня", "Bugun yetkazildi")}</Text>
        {loading ? <ShimmerSkeleton width={140} height={30} radius={8} style={{ marginTop: 8, marginBottom: 4 }} /> : failed ? (
          <>
            <Text style={[big, { fontSize: 32, lineHeight: 40 }]}>—</Text>
            <Text style={small}>{t("Нет связи — потяните вниз, чтобы обновить", "Aloqa yo'q — yangilash uchun pastga torting")}</Text>
          </>
        ) : (
          <>
            <Text style={[big, { fontSize: 33, lineHeight: 41 }]}>
              {/* Счёт сервера не пришёл — «довезено 0» было бы неправдой. */}
              {todayKpi ? <>{delivered}<Text style={{ fontFamily: Typography.fontSemibold, fontSize: 17, letterSpacing: 0, color: colors.hero.inkSoft }}>{t(` из ${total}`, ` / ${total}`)}</Text></> : "—"}
            </Text>
            <View style={{ marginTop: 8, marginBottom: 8 }}><PlateBar height={6} share={todayKpi && total > 0 ? delivered / total : 0} /></View>
            <Text style={small}>
              {left.length > 0 || !todayKpi ? t(`Осталось ${left.length}`, `${left.length} ta qoldi`) : total === 0 ? t("Нет заказов на сегодня", "Bugunga buyurtma yo'q") : t("Все доставлены!", "Hammasi yetkazildi!")}
            </Text>
          </>
        )}
      </Plate>
      <MainButton icon="truck" label={t("Доставки", "Yetkazish")} onPress={open} />
      <MoneyRows role={role} />
      <View>
        <SectionHead title={t("Что везти", "Yetkaziladi")} count={left.length > 0 ? String(left.length) : undefined} action={t("Все", "Hammasi")} onAction={open} />
        {staleAt !== null ? <View style={{ paddingHorizontal: Spacing.xs }}><StaleNote at={staleAt} /></View> : null}
        {loading ? <RowsSkeleton count={3} /> : failed ? (
          <Group>
            <EmptyNote compact icon="wifi-off" tone="amber" title={t("Не удалось загрузить доставки", "Yetkazishlar yuklanmadi")}
              text={t("Это сбой связи, а не пустой день. Потяните вниз, чтобы обновить.", "Bu aloqa uzilishi, kun bo'sh emas. Yangilash uchun pastga torting.")} />
          </Group>
        ) : left.length === 0 ? (
          <Group><EmptyNote compact icon="truck" title={total > 0 ? t("Маршрут пройден", "Marshrut yakunlandi") : t("Доставок пока нет", "Hali yetkazish yo'q")} /></Group>
        ) : (
          <Group>
            {left.slice(0, SHOWN).map(({ order: d, refused }) => {
              const look = refused ? REFUSED : LOOK[d.deliveryStatus] ?? UNKNOWN;
              return <Row key={d.id} lead={<IconTile icon={look.icon} tone={look.tone} />} title={d.shopName ?? d.orderNumber} subtitle={d.shopAddress || d.orderNumber}
                side={<StatePill label={refused ? t("Отметка не принята", "Belgi qabul qilinmadi") : deliveryStatusLabel(d.deliveryStatus)} tone={look.pill} />} onPress={open} />;
            })}
          </Group>
        )}
      </View>
    </HomeScroll>
  );
}
