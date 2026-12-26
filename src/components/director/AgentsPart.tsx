/** Агенты: сегодня — кто где и что успел, за неделю и месяц — кто сколько принёс. */
import React, { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getAgentDays, getAgentLocations, getEmployees, getPlanForecast, getPlans, getTeamAgents, type TeamAgent } from "../../api";
import { useNow } from "../../hooks/useNow";
import { useScreenFocused } from "../../hooks/useScreenFocused";
import { useToday } from "../../hooks/useToday";
import { useT } from "../../i18n";
import { FORECAST_TONE, forecastWord } from "../../lib/forecast";
import { money } from "../../lib/monthly-plan";
import { plural } from "../../lib/plural";
import { dayTotals, teamToday, type AgentToday } from "../../lib/team";
import { dots } from "../../lib/text";
import { hasScore } from "../../lib/score";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { Failed } from "../home/Overview";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, Row, RowsSkeleton, StatePill } from "../kit/Group";
import { FilterChips } from "../kit/Segmented";
import { Figures } from "./Figures";
import { PersonFace } from "./PersonFace";
import { seenWords } from "./seen-words";

type Span = "day" | "week" | "month";

export function AgentsPart() {
  const t = useT();
  const [span, setSpan] = useState<Span>("day");
  return (
    <View>
      <View style={{ marginHorizontal: -Spacing.lg }}>
        <FilterChips testID="team-span" value={span} onChange={setSpan} items={[
          { key: "day", label: t("Сегодня", "Bugun") }, { key: "week", label: t("Неделя", "Hafta") }, { key: "month", label: t("Месяц", "Oy") },
        ]} />
      </View>
      {span === "day" ? <Today /> : <Period span={span} />}
    </View>
  );
}

function Today() {
  const t = useT();
  const day = useToday();
  const watching = useScreenFocused();
  const now = useNow(30_000, watching);
  const people = useQuery({ queryKey: ["employees"], queryFn: getEmployees, retry: false, staleTime: 5 * 60_000 });
  const days = useQuery({ queryKey: ["teamDay", day], queryFn: () => getAgentDays(day), retry: false });
  const plans = useQuery({ queryKey: ["supervisorPlans", day, null], queryFn: () => getPlans(undefined, day), retry: false });
  const points = useQuery({ queryKey: ["agentLocations"], queryFn: getAgentLocations, retry: false, refetchInterval: watching ? 30_000 : false });

  if (!people.data) return people.isError ? <Failed whole title={t("Не удалось загрузить команду", "Jamoa yuklanmadi")} /> : <RowsSkeleton count={7} lead={44} />;
  const team = teamToday({ people: people.data.data, days: days.data, plans: plans.data, points: points.data, now });
  if (team.length === 0) return <Group><EmptyNote compact icon="users" title={t("Агентов пока нет", "Hali agent yo'q")} text={t("Добавьте сотрудника на сайте, в разделе «Сотрудники».", "Xodimni saytda, «Xodimlar» bo'limida qo'shing.")} /></Group>;
  const sum = dayTotals(team);
  return (
    <View style={{ gap: Spacing.lg }}>
      <Figures testID="team-day" items={[
        { key: "online", label: t("На связи", "Aloqada"), value: points.data ? String(sum.online) : "—", of: t(` из ${team.length}`, ` / ${team.length}`) },
        { key: "visits", label: t("Визиты", "Tashriflar"), value: sum.all > 0 ? String(sum.done) : "—", of: sum.all > 0 ? t(` из ${sum.all}`, ` / ${sum.all}`) : undefined },
        { key: "orders", label: t("Заказы", "Buyurtmalar"), value: days.data ? String(sum.orders) : "—" },
      ]} />
      <Group>{team.map(a => <AgentRow key={a.id} agent={a} located={points.data !== undefined} today={day} />)}</Group>
    </View>
  );
}

function AgentRow({ agent: a, located, today }: { agent: AgentToday; located: boolean; today: string }) {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const orders = a.orders === null ? null : a.orders === 0 ? t("заказов нет", "buyurtma yo'q") : t(`${a.orders} ${plural(a.orders, "заказ", "заказа", "заказов")}`, `${a.orders} ta buyurtma`);
  return (
    <Row
      testID={`team-agent-${a.id}`} lead={<PersonFace id={a.id} name={a.name} online={located ? a.seen?.online === true : undefined} />} title={a.name}
      subtitleLines={2} subtitle={dots(a.visits ? t(`визиты ${a.visits.done} из ${a.visits.all}`, `tashrif ${a.visits.done} / ${a.visits.all}`) : null, orders)}
      note={located ? { text: seenWords(a.seen, t, today), color: a.seen?.online ? colors.status.successInk : colors.text.tertiary, lines: 2 } : undefined}
      value={a.sum > 0 ? money(a.sum) : undefined}
      onPress={() => router.push({ pathname: "/team/[id]", params: { id: String(a.id) } })}
    />
  );
}

const GRADE = { A: "success", B: "success", C: "warning", D: "danger", F: "danger" } as const;

function Period({ span }: { span: "week" | "month" }) {
  const t = useT();
  const router = useRouter();
  const { data, isError } = useQuery({ queryKey: ["teamAgents", span], queryFn: () => getTeamAgents(span), retry: false });
  // Прогноз плана бывает только у месяца.
  const { data: forecast } = useQuery({ queryKey: ["planForecast"], queryFn: getPlanForecast, retry: false, staleTime: 5 * 60_000, enabled: span === "month" });
  if (!data) return isError ? <Failed whole title={t("Не удалось загрузить команду", "Jamoa yuklanmadi")} /> : <RowsSkeleton count={7} lead={44} />;
  if (data.length === 0) return <Group><EmptyNote compact icon="users" title={t("Агентов пока нет", "Hali agent yo'q")} /></Group>;
  const plans = new Map(span === "month" ? forecast?.agents.filter(a => a.plan).map(a => [a.userId, a]) : []);
  const pill = (a: TeamAgent) => {
    const line = plans.get(a.agentId);
    return line ? <StatePill label={forecastWord(line.tone, t)} tone={FORECAST_TONE[line.tone]} />
      : hasScore(a) ? <StatePill label={"KPI " + Math.round(a.kpiScore)} tone={GRADE[a.kpiGrade] ?? "muted"} />
      : <StatePill label={t("нет данных", "ma'lumot yo'q")} tone="muted" />;
  };
  return (
    <Group>
      {[...data].sort((a, b) => b.revenue - a.revenue).map(a => (
        <Row key={a.agentId} lead={<PersonFace id={a.agentId} name={a.agentName} />} title={a.agentName}
          subtitleLines={2} subtitle={dots(t(`${a.orderCount} ${plural(a.orderCount, "заказ", "заказа", "заказов")}`, `${a.orderCount} ta buyurtma`), a.totalPlans > 0 ? t(`визиты ${Math.round((a.visitedPlans / a.totalPlans) * 100)}%`, `tashrif ${Math.round((a.visitedPlans / a.totalPlans) * 100)}%`) : null)}
          value={money(a.revenue)} side={pill(a)} onPress={() => router.push({ pathname: "/team/[id]", params: { id: String(a.agentId) } })} />
      ))}
    </Group>
  );
}
