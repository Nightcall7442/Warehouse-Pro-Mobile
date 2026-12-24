/**
 * «Планы» — визиты команды на день. Открывают супервайзер и директор.
 *
 * Было: одна лента визитов с заголовком-именем — сколько прошёл каждый, не
 * видно; нажатие на визит ничего не делало; назначенное по ошибке с телефона
 * не убрать; о ком нет ни одного визита, экран молчал. Теперь строка — человек
 * с ходом дня, внутри его визиты, внизу — кому ещё не назначено.
 */
import React, { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getPlans } from "../../api";
import { useHardwareBack } from "../../hooks/useHardwareBack";
import { usePullQueries } from "../../hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../hooks/useRefreshOnFocus";
import { useScreenFocused } from "../../hooks/useScreenFocused";
import { useScrollBar } from "../../hooks/useScrollBar";
import { useScrollTopOnChange } from "../../hooks/useScrollTopOnChange";
import { useScrollTopOnFocus } from "../../hooks/useScrollTopOnFocus";
import { useToday } from "../../hooks/useToday";
import { useVisitChanges } from "../../hooks/useVisitChanges";
import { useVisitors } from "../../hooks/useVisitors";
import { useLang, useT } from "../../i18n";
import { dayMonth, dayName } from "../../lib/dates";
import { errorText } from "../../lib/error-text";
import { canChange, dayDate, freeOfDay, peopleOfDay, teamRows, type TeamRow } from "../../lib/team-plans";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography, safeBottomPadding } from "../../theme";
import { FadeInItem } from "../Animated";
import { StaleNote } from "../StaleNote";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, RowsSkeleton, SectionHead } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { ProgressLine } from "../kit/ProgressLine";
import { SCREEN_END } from "../kit/sizes";
import { OnBackdrop } from "../kit/tone";
import { BarButton, TopBar } from "../kit/TopBar";
import { CreatePlanModal } from "./CreatePlanModal";
import { FreeCell, PersonCell, TeamVisitCell, type TeamHandlers } from "./TeamCells";
import { VisitWindow, type VisitJob } from "./VisitWindow";
import { WeekStrip } from "./WeekStrip";

const KEYS = [["supervisorPlans"], ["visitors"]];
type Person = { id: number; name: string };

export function SupervisorPlansView({ over }: { /** Открыт поверх другого экрана, а не вкладкой: нужна стрелка назад. */ over?: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const t = useT();
  const lang = useLang();
  const today = useToday();
  // Пусто — сегодня: открытый с вечера экран утром сам встаёт на новый день.
  const [other, setOther] = useState<string | null>(null);
  const day = other ?? today;
  // Со страницы сотрудника планы открываются сразу его.
  const asked = Number(useLocalSearchParams<{ agent?: string }>().agent) || null;
  const [only, setOnly] = useState<number | null>(asked);
  // Раскрыт или свёрнут руками; не трогали — раскрыт, только если человек на экране один.
  const [opened, setOpened] = useState<ReadonlyMap<number, boolean>>(new Map());
  const [picked, setPicked] = useState<ReadonlySet<number> | null>(null);
  const [job, setJob] = useState<VisitJob | null>(null);
  const [jobOpen, setJobOpen] = useState(false);
  const [assign, setAssign] = useState<{ key: number; person: Person | null } | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const opening = useRef(0);

  const listRef = useRef<Animated.FlatList<TeamRow>>(null);
  const { y, onScroll } = useScrollBar();
  useScrollTopOnFocus(listRef);
  useScrollTopOnChange(listRef, [day, only]);
  useRefreshOnFocus(KEYS);
  const { control } = usePullQueries(KEYS);
  // Опрос — только на открытом экране: вкладки не размонтируются, и забытый с
  // утра экран будил бы телефон раз в минуту весь день.
  const watching = useScreenFocused();
  const { data: plans, isError, error, dataUpdatedAt, refetch } = useQuery({
    queryKey: ["supervisorPlans", day, null], queryFn: () => getPlans(undefined, day), refetchInterval: watching ? 60_000 : false,
  });
  const { data: visitors } = useVisitors();

  const everyone = useMemo(() => peopleOfDay(plans ?? [], id => t(`Сотрудник ${id}`, `Xodim ${id}`)), [plans, t]);
  const people = useMemo(() => (only ? everyone.filter(p => p.id === only) : everyone), [everyone, only]);
  const free = useMemo(() => freeOfDay(everyone, visitors ?? []).filter(v => !only || v.id === only), [everyone, visitors, only]);
  const alone = people.length === 1;
  const open = useMemo(() => new Set(people.filter(p => opened.get(p.id) ?? alone).map(p => p.id)), [people, opened, alone]);
  const rows = useMemo(() => teamRows(people, free, open), [people, free, open]);
  const load = useMemo(() => (plans ? new Map(everyone.map(p => [p.id, p.total])) : undefined), [plans, everyone]);
  const total = people.reduce((n, p) => n + p.total, 0), done = people.reduce((n, p) => n + p.done, 0);
  const changeable = (plans ?? []).some(p => canChange(p, day, today));
  // Пока выбирали, визит могли закрыть — он выпадает из выбора сам.
  const chosen = useMemo(() => (picked ? (plans ?? []).filter(p => picked.has(p.id) && canChange(p, day, today)) : []), [picked, plans, day, today]);

  const stop = useCallback(() => setPicked(null), []);
  useHardwareBack(picked !== null, stop);
  const go = (next: string) => { setOther(next === today ? null : next); stop(); };
  const changes = useVisitChanges(() => { stop(); setJobOpen(false); });

  const on = useMemo<TeamHandlers>(() => ({
    toggle: id => setOpened(before => new Map(before).set(id, !(before.get(id) ?? alone))),
    open: plan => { setJob({ key: ++opening.current, plans: [plan], step: "visit" }); setJobOpen(true); },
    pick: ids => setPicked(before => {
      const next = new Set(before);
      const all = ids.length > 0 && ids.every(id => next.has(id));
      for (const id of ids) if (all) next.delete(id); else next.add(id);
      return next;
    }),
    assign: person => { setAssign({ key: ++opening.current, person }); setAssignOpen(true); },
  }), [alone]);
  const change = (step: "day" | "person") => { setJob({ key: ++opening.current, plans: chosen, step }); setJobOpen(true); };

  const renderItem = useCallback(({ item }: { item: TeamRow }) => {
    if (item.type === "person") return <PersonCell row={item} day={day} today={today} picked={picked} on={on} />;
    if (item.type === "visit") return <TeamVisitCell row={item} day={day} today={today} picked={picked} on={on} />;
    if (item.type === "head") return <SectionHead title={t("Без визитов", "Tashrifsiz")} count={String(item.count)} style={{ marginTop: Spacing.lg }} />;
    return <FreeCell person={item.person} first={item.first} last={item.last} past={day < today} onAssign={on.assign} />;
  }, [day, today, picked, on, t]);

  const shownName = only ? everyone.find(p => p.id === only)?.name ?? visitors?.find(v => v.id === only)?.name : null;
  const when = day === today ? t("Сегодня", "Bugun") : dayName(dayDate(day), lang).replace(/^./, c => c.toUpperCase());
  const none = chosen.length === 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      {picked ? (
        <TopBar title={t(`Выбрано: ${chosen.length}`, `Tanlandi: ${chosen.length}`)} y={y} onBack={stop}><WeekStrip day={day} today={today} onChange={go} /></TopBar>
      ) : (
        <TopBar title={t("Планы", "Rejalar")} y={y} onBack={over ? () => router.back() : undefined} right={<>
          {/* Экран норм ушёл из панели вкладок — дверь сюда. */}
          <BarButton icon="target" label={t("Нормы", "Normalar")} onPress={() => router.push("/team/norms")} />
          {changeable ? <BarButton icon="check-square" label={t("Выбрать визиты", "Tashriflarni tanlash")} onPress={() => setPicked(new Set())} testID="plans-select" /> : null}
          <BarButton icon="plus" label={t("Назначить визиты", "Tashrif belgilash")} active onPress={() => { setAssign({ key: ++opening.current, person: only && shownName ? { id: only, name: shownName } : null }); setAssignOpen(true); }} testID="plans-assign" />
        </>}><WeekStrip day={day} today={today} onChange={go} /></TopBar>
      )}

      <Animated.FlatList
        ref={listRef} data={plans ? rows : []} keyExtractor={row => row.key} renderItem={renderItem} extraData={picked}
        onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false} initialNumToRender={16}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: SCREEN_END + (over ? insets.bottom : 0) }}
        ListHeaderComponent={
          <View style={{ paddingTop: Spacing.xs, paddingBottom: Spacing.md, gap: Spacing.md }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 36, paddingHorizontal: Spacing.xs }}>
              <Text numberOfLines={1} style={{ flex: 1, fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: colors.text.primary }}>{when}, {dayMonth(dayDate(day), lang)}</Text>
              {day === today ? null : <MiniButton height={36} icon="corner-up-left" label={t("Сегодня", "Bugun")} onPress={() => go(today)} testID="plans-today" />}
            </View>
            {total > 0 && day <= today ? (
              <View style={{ gap: 7, paddingHorizontal: Spacing.xs }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.base, color: colors.text.secondary, fontVariant: ["tabular-nums"] }}>{t(`Пройдено ${done} из ${total}`, `${total} tadan ${done} tasi bajarildi`)}</Text>
                  <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.base, color: colors.text.primary, fontVariant: ["tabular-nums"] }}>{Math.round((done / total) * 100)}%</Text>
                </View>
                <OnBackdrop value><ProgressLine part={done / total} /></OnBackdrop>
              </View>
            ) : null}
            {only && shownName ? <View style={{ flexDirection: "row" }}><OnBackdrop value><MiniButton height={36} tone="quiet" icon="users" label={t("Показать всю команду", "Butun jamoani ko'rsatish")} onPress={() => setOnly(null)} testID="plans-everyone" /></OnBackdrop></View> : null}
            {isError && plans ? <StaleNote at={dataUpdatedAt} /> : null}
            {!plans ? (
              isError
                ? <Group><EmptyNote compact icon="wifi-off" tone="amber" title={t("Не удалось загрузить планы", "Rejalar yuklanmadi")} text={errorText(error)} action={t("Повторить", "Qayta urinish")} onAction={() => { void refetch(); }} /></Group>
                : <RowsSkeleton count={6} lead={44} />
            ) : people.length === 0 ? (
              <Group><EmptyNote compact icon="calendar" title={day < today ? t("В этот день визитов не было", "Bu kuni tashrif bo'lmagan") : t("Визиты ещё не назначены", "Tashriflar hali belgilanmagan")}
                text={visitors?.length === 0 ? t("Агентов пока нет — добавьте сотрудника на сайте.", "Hali agent yo'q — xodimni saytda qo'shing.") : undefined} /></Group>
            ) : null}
          </View>
        }
      />

      {picked ? (
        <FadeInItem style={{ flexDirection: "row", gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: over ? safeBottomPadding(insets.bottom, Spacing.md) : Spacing.md, backgroundColor: colors.bg.card, borderTopWidth: 1, borderTopColor: colors.border.default }}>
          <MiniButton grow height={48} icon="calendar" label={t("Перенести", "Ko'chirish")} disabled={none} onPress={() => change("day")} testID="picked-move" />
          <MiniButton grow height={48} icon="user" label={t("Передать", "Berish")} disabled={none} onPress={() => change("person")} testID="picked-give" />
          <MiniButton height={48} tone="danger" icon="trash-2" accessibilityLabel={t("Снять визиты", "Tashriflarni olib tashlash")} disabled={none} busy={changes.removing} onPress={() => changes.askRemove(chosen)} style={{ width: 54 }} testID="picked-remove" />
        </FadeInItem>
      ) : null}

      {job ? <VisitWindow key={`v${job.key}`} job={job} visible={jobOpen} day={day} today={today} load={load} changes={changes} onClose={() => setJobOpen(false)} /> : null}
      {assign ? (
        <CreatePlanModal key={`a${assign.key}`} visible={assignOpen} day={day} today={today} person={assign.person} onClose={() => setAssignOpen(false)}
          onCreated={(at, id) => { go(at); if (only !== id) setOnly(null); setOpened(before => new Map(before).set(id, true)); }} />
      ) : null}
    </View>
  );
}
