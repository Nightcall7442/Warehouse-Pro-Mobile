/**
 * «Нормы»: у кого какая норма на месяц и сколько из неё сделано.
 *
 * Здесь стояло два раздела. «Визиты» повторял «Планы» хуже: отбор по сотруднику
 * в нём не открывался никогда. Он убран — визиты на шаг назад, в «Планах».
 * Поставить норму можно было только из «Планов», не видя прежней; теперь —
 * здесь, нажатием на человека, и на следующий месяц тоже.
 */
import { useCallback, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { getPlanForecast, getSalesTargetSummary, type ForecastTone, type NormRow, type Visitor } from "../../src/api";
import { usePullQueries } from "../../src/hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useScrollTopOnChange } from "../../src/hooks/useScrollTopOnChange";
import { useScrollTopOnFocus } from "../../src/hooks/useScrollTopOnFocus";
import { useToday } from "../../src/hooks/useToday";
import { useVisitors } from "../../src/hooks/useVisitors";
import { useT } from "../../src/i18n";
import { errorText } from "../../src/lib/error-text";
import { FORECAST_TONE, forecastWord } from "../../src/lib/forecast";
import { wholeMonth } from "../../src/lib/months";
import { money, moneyPair } from "../../src/lib/monthly-plan";
import { dayDate } from "../../src/lib/team-plans";
import { dots } from "../../src/lib/text";
import { useThemeColors } from "../../src/store/theme";
import { Spacing } from "../../src/theme";
import { StaleNote } from "../../src/components/StaleNote";
import { Figures } from "../../src/components/director/Figures";
import { MonthSwitch } from "../../src/components/director/MonthSwitch";
import { PersonFace } from "../../src/components/director/PersonFace";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { Group, GroupedCell, IconTile, Row, RowsSkeleton, SectionHead, StatePill } from "../../src/components/kit/Group";
import { MiniButton } from "../../src/components/kit/MiniButton";
import { ProgressLine } from "../../src/components/kit/ProgressLine";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { TopBar } from "../../src/components/kit/TopBar";
import { NormWindow } from "../../src/components/plans/NormWindow";

const KEYS = [["salesTargetSummary"], ["planForecast"], ["visitors"]];

type Item =
  | { type: "norm"; key: string; norm: NormRow; first: boolean; last: boolean }
  | { type: "head"; key: string; count: number }
  | { type: "lost"; key: string }
  | { type: "free"; key: string; person: Visitor; first: boolean; last: boolean };

export default function NormsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const t = useT();
  // Сколько месяцев назад; минус один — следующий.
  const [back, setBack] = useState(0);
  const month = wholeMonth(back, dayDate(useToday()));
  const [edit, setEdit] = useState<{ key: number; person: Visitor; norm?: NormRow } | null>(null);
  const [editing, setEditing] = useState(false);
  const opening = useRef(0);

  const listRef = useRef<Animated.FlatList<Item>>(null);
  const { y, onScroll } = useScrollBar();
  useScrollTopOnFocus(listRef);
  useScrollTopOnChange(listRef, [back]);
  useRefreshOnFocus(KEYS);
  const { control } = usePullQueries(KEYS);

  const { data: norms, isError, error, dataUpdatedAt, refetch } = useQuery({ queryKey: ["salesTargetSummary", month.key], queryFn: () => getSalesTargetSummary(month.key) });
  const { data: visitors, errorUpdateCount: peopleFailed, isFetching: askingPeople, refetch: askPeople } = useVisitors();
  // Кому нормы ещё не ставили, не узнать: молчание читалось бы как «норма есть у всех».
  const peopleLost = !visitors && peopleFailed > 0;
  // Прогноз сервер считает только на идущий месяц — те же слова, что в «Команде».
  const { data: forecast } = useQuery({ queryKey: ["planForecast"], queryFn: getPlanForecast, retry: false, staleTime: 5 * 60_000, enabled: back === 0 });
  const tones = useMemo(() => new Map(back === 0 ? forecast?.agents.map(a => [a.userId, a.tone]) : []), [back, forecast]);

  const items = useMemo((): Item[] => {
    if (!norms) return [];
    const has = new Set(norms.map(n => n.userId));
    // В прошедшем месяце нормы уже не ставят — и звать к этому незачем.
    const free = back > 0 ? [] : (visitors ?? []).filter(v => !has.has(v.id));
    return [
      ...norms.map((norm, i): Item => ({ type: "norm", key: `n-${norm.userId}`, norm, first: i === 0, last: i === norms.length - 1 })),
      ...(peopleLost && back <= 0 ? [{ type: "lost", key: "lost" } as const] : []),
      ...(free.length > 0 ? [{ type: "head", key: "free", count: free.length } as const] : []),
      ...free.map((person, i): Item => ({ type: "free", key: `f-${person.id}`, person, first: i === 0, last: i === free.length - 1 })),
    ];
  }, [norms, visitors, peopleLost, back]);

  const open = useCallback((person: Visitor, norm?: NormRow) => { setEdit({ key: ++opening.current, person, norm }); setEditing(true); }, []);
  const renderItem = useCallback(({ item }: { item: Item }) => {
    if (item.type === "head") return <SectionHead title={t("Без нормы", "Normasiz")} count={String(item.count)} style={{ marginTop: Spacing.lg }} />;
    if (item.type === "lost") {
      return (
        <Group style={{ marginTop: Spacing.lg }}>
          <Row
            testID="norms-people-lost" lead={<IconTile icon="wifi-off" tone="amber" />} titleLines={2} subtitleLines={2}
            title={t("Сотрудники не загрузились", "Xodimlar yuklanmadi")} subtitle={t("Кому норма ещё не поставлена, пока не видно", "Kimga norma qo'yilmagani hozircha ko'rinmaydi")}
            action={<MiniButton icon="refresh-cw" accessibilityLabel={t("Повторить", "Qayta urinish")} busy={askingPeople} onPress={() => { void askPeople(); }} />}
          />
        </Group>
      );
    }
    if (item.type === "free") {
      return (
        <GroupedCell first={item.first} last={item.last}>
          <Row lead={<PersonFace id={item.person.id} name={item.person.name} />} title={item.person.name} titleLines={2} subtitle={item.person.role === "merchandiser" ? t("мерчандайзер", "merchandayzer") : null}
            action={<MiniButton height={36} label={t("Поставить", "Qo'yish")} onPress={() => open(item.person)} testID={`norm-set-${item.person.id}`} />} actionWidth={104} />
        </GroupedCell>
      );
    }
    const { norm } = item;
    const person = visitors?.find(v => v.id === norm.userId) ?? { id: norm.userId, name: norm.userName ?? "—" };
    return <GroupedCell first={item.first} last={item.last}><NormLine norm={norm} name={person.name} future={back < 0} tone={tones.get(norm.userId)} onPress={back > 0 ? undefined : () => open(person, norm)} /></GroupedCell>;
  }, [askPeople, askingPeople, back, open, t, tones, visitors]);

  // Факт — только тех, у кого есть норма по деньгам: чужая выручка завысила бы выполнение.
  const paid = (norms ?? []).filter(n => Number(n.targetAmount) > 0);
  const totalTarget = paid.reduce((sum, n) => sum + Number(n.targetAmount), 0);
  const totalActual = paid.reduce((sum, n) => sum + Number(n.actualAmount), 0);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Нормы", "Normalar")} y={y} onBack={() => router.back()}>
        <View style={{ paddingHorizontal: Spacing.sm, paddingBottom: 4 }}><MonthSwitch back={back} onChange={setBack} ahead={1} /></View>
      </TopBar>
      <Animated.FlatList
        ref={listRef} data={items} keyExtractor={item => item.key} renderItem={renderItem}
        onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false} initialNumToRender={12}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: SCREEN_END }}
        ListHeaderComponent={
          <View style={{ paddingTop: Spacing.xs, paddingBottom: Spacing.lg, gap: Spacing.md }}>
            {isError && norms ? <StaleNote at={dataUpdatedAt} /> : null}
            {!norms ? (
              isError
                ? <Group><EmptyNote compact icon="wifi-off" tone="amber" title={t("Не удалось загрузить нормы", "Normalar yuklanmadi")} text={errorText(error)} action={t("Повторить", "Qayta urinish")} onAction={() => { void refetch(); }} /></Group>
                : <RowsSkeleton count={6} lead={44} />
            ) : norms.length === 0 ? (
              <Group><EmptyNote compact icon="target" title={back > 0 ? t("В этом месяце норм не было", "Bu oyda norma bo'lmagan") : t("Норм на этот месяц нет", "Bu oyga norma yo'q")}
                text={back > 0 ? undefined : t("Поставьте норму — агент увидит, сколько осталось до неё.", "Norma qo'ying — agent unga qancha qolganini ko'radi.")} /></Group>
            ) : totalTarget > 0 ? (
              <Figures testID="norms-total" items={[
                { key: "plan", label: t("План", "Reja"), value: money(totalTarget) },
                ...(back < 0 ? [] : [
                  { key: "fact", label: t("Факт", "Fakt"), value: money(totalActual) },
                  { key: "pct", label: t("Выполнено", "Bajarildi"), value: `${Math.round((totalActual / totalTarget) * 100)}%` },
                ]),
              ]} />
            ) : null}
          </View>
        }
      />
      {edit ? <NormWindow key={edit.key} visible={editing} person={edit.person} norm={edit.norm} from={month.from} to={month.to} onClose={() => setEditing(false)} /> : null}
    </View>
  );
}

function NormLine({ norm, name, future, tone, onPress }: { norm: NormRow; name: string; /** Месяц ещё не начался: сделанного нет. */ future: boolean; tone?: ForecastTone; onPress?: () => void }) {
  const t = useT();
  const colors = useThemeColors();
  const target = Number(norm.targetAmount) || 0, actual = Number(norm.actualAmount) || 0;
  const orders = norm.orderCountTarget ?? 0, visits = Math.round(Number(norm.visitTarget ?? 0));
  const doneVisits = Math.round(Number(norm.actualVisitPct ?? 0));
  const [fact, plan] = moneyPair(actual, target);
  const words = [
    orders > 0 && (future ? t(`заказов ${orders}`, `buyurtma ${orders}`) : t(`заказы ${norm.actualOrderCount ?? 0} из ${orders}`, `buyurtma ${norm.actualOrderCount ?? 0} / ${orders}`)),
    visits > 0 && (future ? t(`визиты ${visits} %`, `tashrif ${visits} %`) : t(`визиты ${doneVisits} из ${visits} %`, `tashrif ${doneVisits} / ${visits} %`)),
  ];
  // Главное — деньги; у кого их в норме нет, полоса идёт по визитам или заказам.
  const part = target > 0 ? actual / target : visits > 0 ? doneVisits / visits : orders > 0 ? (norm.actualOrderCount ?? 0) / orders : 0;
  const known = tone && tone !== "none" && tone !== "early" ? tone : null;
  const bar = future ? undefined : known === "red" ? colors.status.danger : known === "yellow" ? colors.status.warning : known === "green" ? colors.status.success : undefined;
  return (
    <Row
      testID={`norm-${norm.userId}`} lead={<PersonFace id={norm.userId} name={name} />} title={name} onPress={onPress}
      subtitle={target > 0 ? (future ? plan : t(`${fact} из ${plan}`, `${fact} / ${plan}`)) : dots(...words)}
      note={target > 0 && words.some(Boolean) ? { text: dots(...words), color: colors.text.tertiary, wide: true } : undefined}
      value={future ? undefined : `${Math.round(part * 100)}%`} side={!future && known ? <StatePill label={forecastWord(known, t)} tone={FORECAST_TONE[known]} /> : undefined} chevron={future && !!onPress}
      below={future ? undefined : <View style={{ marginTop: 9 }}><ProgressLine part={part} color={bar} /></View>}
    />
  );
}
