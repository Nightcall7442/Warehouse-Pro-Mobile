/**
 * «Визиты сегодня» — маршрут агента, пять строк вокруг следующей точки.
 *
 * Раньше показывались первые пять по списку: к обеду все они уже посещены, и
 * экран «Мой день» не говорил главного — куда ехать дальше. Теперь видна
 * последняя пройденная, следующая и то, что за ней. Порядок и номера — те же,
 * что на «Плане» (lib/day-plan).
 */
import React, { useMemo } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useT } from "../../i18n";
import type { TodayPlans } from "../../hooks/useTodayPlans";
import { clock } from "../../lib/dates";
import { dayLine, dayPlan } from "../../lib/day-plan";
import { dots } from "../../lib/text";
import { Spacing } from "../../theme";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, Row, RowsSkeleton, SectionHead, StatePill } from "../kit/Group";
import { RouteMark } from "../plans/RouteMark";
import { StaleNote } from "../StaleNote";

const SHOWN = 5;

export function VisitsToday({ today: { plans, loading, failed, staleAt } }: { today: TodayPlans }) {
  const router = useRouter();
  const t = useT();
  const { line, next } = useMemo(() => {
    const day = dayPlan(plans ?? []);
    return { line: dayLine(day), next: day.ahead.length > 0 ? day.passed.length : -1 };
  }, [plans]);
  const from = Math.max(0, Math.min(next < 0 ? line.length : next - 1, line.length - SHOWN));
  const shown = line.slice(from, from + SHOWN);
  const open = () => router.push("/(tabs)/plan");

  return (
    <View>
      <SectionHead title={t("Визиты сегодня", "Bugungi tashriflar")} action={t("Маршрут", "Marshrut")} onAction={open} />
      {staleAt !== null ? <View style={{ paddingHorizontal: Spacing.xs }}><StaleNote at={staleAt} /></View> : null}
      {loading ? (
        <RowsSkeleton count={3} lead={36} />
      ) : failed ? (
        /* Сбой связи — не пустой маршрут.
           Раньше этой ветки не было: при неудачном запросе список выходил
           пустым, и экран честно писал «На сегодня визитов нет». Агент,
           открывший приложение в подвале магазина, делал единственный
           разумный вывод — что маршрут не назначили — и уезжал. */
        <Group>
          <EmptyNote compact icon="wifi-off" tone="amber" title={t("Не удалось загрузить визиты", "Tashriflar yuklanmadi")}
            text={t("Это сбой связи, а не пустой маршрут. Потяните вниз, чтобы обновить.", "Bu aloqa uzilishi, marshrut bo'sh emas. Yangilash uchun pastga torting.")} />
        </Group>
      ) : line.length === 0 ? (
        <Group><EmptyNote compact icon="map-pin" title={t("На сегодня визитов нет", "Bugun tashrif yo'q")} /></Group>
      ) : (
        <Group>
          {shown.map(({ plan, n }, i) => {
            const isNext = from + i === next;
            return (
              <Row
                key={plan.id}
                lead={<RouteMark n={n} status={plan.status} next={isNext} />}
                title={plan.shopName ?? t("Магазин", "Do'kon")}
                subtitle={dots(plan.status === "visited" && clock(plan.visitedAt), plan.shopAddress) || undefined}
                dim={plan.status === "visited"}
                side={plan.status === "visited" ? <StatePill label={t("Посещён", "Tashrif")} tone="success" />
                  : plan.status === "skipped" ? <StatePill label={t("Отложен", "Keyinga")} tone="warning" />
                  : isNext ? <StatePill label={t("Следующий", "Keyingi")} tone="brand" solid />
                  : <StatePill label={t("План", "Reja")} tone="muted" />}
                onPress={() => { if (plan.shopId) router.push(`/shop/${plan.shopId}`); else open(); }}
              />
            );
          })}
          {line.length > shown.length ? <Row key="all" title={t("Весь маршрут", "Butun marshrut")} value={String(line.length)} chevron onPress={open} /> : null}
        </Group>
      )}
    </View>
  );
}
