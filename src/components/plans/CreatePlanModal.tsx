/**
 * Назначить визиты: кому, на какой день, в какие магазины.
 *
 * Можно было назначить только всю территорию разом и только агенту: один
 * магазин или мерчандайзера с телефона не поставить. Не загрузившийся список
 * выглядел как «Нет магазинов», а закрытое мимоходом окно теряло выбор молча.
 */
import React, { useCallback, useMemo, useState } from "react";
import { FlatList, TextInput, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createPlans, getAllShops, getPlans, type ShopSummary } from "../../api";
import { useLang, useT } from "../../i18n";
import { ask } from "../../lib/ask";
import { assignRows, findShops, plannedShops, shopAreas, type AssignRow, type ShopArea } from "../../lib/assign-shops";
import { errorText } from "../../lib/error-text";
import { dayMonth } from "../../lib/dates";
import { afterKeyboard } from "../../lib/keyboard";
import { plural } from "../../lib/plural";
import { VISIT_FIGURES } from "../../lib/stale-keys";
import { dayDate, shiftDay } from "../../lib/team-plans";
import { dots } from "../../lib/text";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { notify } from "../../store/toast";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { PersonFace } from "../director/PersonFace";
import { CheckColumn, CheckMark } from "../kit/CheckMark";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, GroupedCell, IconTile, Row, RowsSkeleton } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { SearchField } from "../kit/SearchField";
import { Sheet } from "../kit/Sheet";
import { DayChips } from "./DayChips";
import { PeopleList } from "./PeopleList";

/** Больше за один раз сервер не берёт. */
const MAX_SHOPS = 500;
const NOTE_MAX = 500;

export function CreatePlanModal({ visible, day, today, person, onClose, onCreated }: {
  visible: boolean;
  /** День, открытый на экране; прошедший — назначаем на сегодня. */
  day: string; today: string;
  person: { id: number; name: string } | null;
  onClose: () => void;
  onCreated: (day: string, personId: number) => void;
}) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const qc = useQueryClient();
  const [step, setStep] = useState<"shops" | "person">("shops");
  const [who, setWho] = useState(person);
  const [on, setOn] = useState(day < today ? today : day);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [search, setSearch] = useState("");
  const [note, setNote] = useState("");

  const shops = useQuery({ queryKey: ["allShops"], queryFn: getAllShops, staleTime: 5 * 60_000, retry: false, enabled: visible });
  // Тот же ключ, что у экрана: на его день второго запроса не будет.
  const plans = useQuery({ queryKey: ["supervisorPlans", on, null], queryFn: () => getPlans(undefined, on), retry: false, enabled: visible });
  const planned = useMemo(() => plannedShops(plans.data), [plans.data]);
  const load = useMemo(() => {
    if (!plans.data) return undefined;
    const n = new Map<number, number>();
    for (const p of plans.data) if (p.agentId !== undefined) n.set(p.agentId, (n.get(p.agentId) ?? 0) + 1);
    return n;
  }, [plans.data]);

  const areas = useMemo(() => shopAreas(shops.data ?? []), [shops.data]);
  const found = useMemo(() => findShops(areas, search), [areas, search]);
  const rows = useMemo(() => assignRows(found, search.trim() || areas.length === 1 ? "all" : opened), [found, search, areas.length, opened]);
  // Уже стоит у этого человека — второй раз не назначить; у другого — можно, но видно.
  const taken = useCallback((shopId: number) => who !== null && !!planned.get(shopId)?.some(p => p.agentId === who.id), [planned, who]);
  const chosen = useMemo(() => [...picked].filter(id => !taken(id)), [picked, taken]);

  const pick = useCallback((ids: readonly number[]) => setPicked(before => {
    const next = new Set(before);
    const all = ids.every(id => next.has(id));
    for (const id of ids) if (all) next.delete(id); else next.add(id);
    return next;
  }), []);
  const toggleArea = useCallback((key: string) => setOpened(before => {
    const next = new Set(before);
    if (!next.delete(key)) next.add(key);
    return next;
  }), []);

  const assign = useMutation({
    mutationFn: () => createPlans({ agentId: who!.id, shopIds: chosen, planDate: on, notes: note.trim() || undefined }),
    onSuccess: ({ created, skipped, closed = 0 }) => {
      const text = dots(t(`Создано визитов: ${created}`, `Yaratildi: ${created} ta tashrif`), skipped > 0 && t(`уже были: ${skipped}`, `allaqachon bor edi: ${skipped}`), closed > 0 && t(`магазины в архиве: ${closed}`, `arxivdagi do'konlar: ${closed}`));
      if (created > 0) notify.success(text); else notify.info(text);
      onCreated(on, who!.id);
      onClose();
    },
    onError: e => notify.error(errorText(e)),
    onSettled: () => { for (const queryKey of VISIT_FIGURES) void qc.invalidateQueries({ queryKey }); },
  });

  const dirty = picked.size > 0 || note.trim() !== "";
  const close = () => {
    if (step === "person") { setStep("shops"); return; }
    if (assign.isPending) return;
    if (!dirty) { onClose(); return; }
    ask(t("Закрыть, не назначив?", "Belgilamasdan yopilsinmi?"), t("Выбранные магазины и заметка пропадут.", "Tanlangan do'konlar va izoh yo'qoladi."), [
      { text: t("Остаться", "Qolish"), style: "cancel" },
      { text: t("Закрыть", "Yopish"), style: "destructive", onPress: onClose },
    ]);
  };

  const count = chosen.length;
  // День — на самой кнопке: чужой день в ленте легко не заметить.
  const when = on === today ? t("сегодня", "Bugunga") : on === shiftDay(today, 1) ? t("завтра", "Ertaga") : t(dayMonth(dayDate(on), lang), `${dayMonth(dayDate(on), lang)}ga`);
  const ready = who !== null && count > 0 && count <= MAX_SHOPS;
  const label = !who ? t("Выберите сотрудника", "Xodimni tanlang")
    : count === 0 ? t("Выберите магазины", "Do'konlarni tanlang")
    : count > MAX_SHOPS ? t(`За раз — не больше ${MAX_SHOPS}`, `Bir martada ${MAX_SHOPS} tadan ko'p emas`)
    : t(`Назначить ${count} ${plural(count, "визит", "визита", "визитов")} на ${when}`, `${when} ${count} ta tashrif belgilash`);

  const renderItem = useCallback(({ item }: { item: AssignRow }) => item.type === "area"
    ? <AreaCell row={item} picked={picked} taken={taken} onPick={pick} onToggle={search.trim() || areas.length === 1 ? undefined : toggleArea} />
    : <ShopCell shop={item.shop} last={item.last} on={picked.has(item.shop.id)} taken={taken(item.shop.id)} others={(planned.get(item.shop.id) ?? []).filter(p => p.agentId !== who?.id).map(p => p.name).filter(Boolean).join(", ")} onPick={pick} />,
  [areas.length, pick, picked, planned, search, taken, toggleArea, who]);

  return (
    <Sheet
      testID="assign-window" visible={visible} onClose={close} tall scroll={false} locked={step === "person" || dirty || assign.isPending}
      title={step === "person" ? t("Кому назначить", "Kimga belgilansin") : t("Назначить визиты", "Tashrif belgilash")}
      footer={step === "person" ? null : (
        <View style={{ gap: Spacing.sm }}>
          {picked.size > 0 ? (
            <TextInput
              testID="assign-note" value={note} onChangeText={setNote} maxLength={NOTE_MAX} placeholder={t("Заметка к визитам — необязательно", "Tashriflarga izoh — ixtiyoriy")} placeholderTextColor={colors.text.tertiary} maxFontSizeMultiplier={1.3}
              style={{ minHeight: 46, paddingHorizontal: Spacing.base, borderRadius: Radii.md, backgroundColor: colors.bg.input, ...soft(isDark).inset, fontFamily: Typography.fontRegular, fontSize: Typography.size.md, color: colors.text.primary }}
            />
          ) : null}
          <MiniButton testID="assign-save" height={50} tone="solid" label={label} disabled={!ready} busy={assign.isPending} onPress={() => assign.mutate()} />
        </View>
      )}
    >
      {step === "person" ? <PeopleList value={who?.id ?? null} load={load} onPick={p => afterKeyboard(() => { setWho(p); setStep("shops"); })} /> : (
        <View style={{ flex: 1, gap: Spacing.md }}>
          <Group style={{ marginHorizontal: Spacing.lg }}>
            <Row
              testID="assign-who" chevron onPress={() => afterKeyboard(() => setStep("person"))} lead={who ? <PersonFace id={who.id} name={who.name} size={40} /> : <IconTile icon="user" size={40} />}
              title={who?.name ?? t("Кому назначить", "Kimga belgilansin")}
              subtitle={who ? (load ? t(`${load.get(who.id) ?? 0} ${plural(load.get(who.id) ?? 0, "визит", "визита", "визитов")} на этот день уже есть`, `shu kunga ${load.get(who.id) ?? 0} ta tashrif bor`) : null) : t("Агент или мерчандайзер", "Agent yoki merchandayzer")}
            />
          </Group>
          <DayChips value={on} today={today} around={day} onChange={setOn} />
          <View style={{ flex: 1 }}>
            <SearchField value={search} onChange={setSearch} placeholder={t("Магазин, адрес, территория", "Do'kon, manzil, hudud")} testID="assign-search" />
            {!shops.data ? (
              shops.isError
                ? <EmptyNote compact icon="wifi-off" tone="amber" title={t("Магазины не загрузились", "Do'konlar yuklanmadi")} text={errorText(shops.error)} action={t("Повторить", "Qayta urinish")} onAction={() => { void shops.refetch(); }} />
                : <View style={{ paddingHorizontal: Spacing.lg }}><RowsSkeleton count={5} lead={24} /></View>
            ) : (
              <FlatList
                data={rows} keyExtractor={r => r.key} renderItem={renderItem} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md }}
                keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} initialNumToRender={14}
                ListEmptyComponent={<EmptyNote compact icon="shopping-bag" title={shops.data.length === 0 ? t("Магазинов пока нет", "Hali do'kon yo'q") : t("Ничего не нашлось", "Hech narsa topilmadi")} />}
              />
            )}
          </View>
        </View>
      )}
    </Sheet>
  );
}

const AreaCell = React.memo(function AreaCell({ row, picked, taken, onPick, onToggle }: {
  row: Extract<AssignRow, { type: "area" }>; picked: ReadonlySet<number>; taken: (shopId: number) => boolean; onPick: (ids: readonly number[]) => void;
  /** Нет — раскрыто поиском, сворачивать нечего. */
  onToggle?: (key: string) => void;
}) {
  const t = useT();
  const area: ShopArea = row.area;
  const free = area.shops.filter(s => !taken(s.id)).map(s => s.id);
  const chosen = free.filter(id => picked.has(id)).length;
  const name = area.name ?? t("Без территории", "Hududsiz");
  const n = area.shops.length;
  return (
    <GroupedCell first={row.first} last={row.last}>
      <Row
        testID={`area-${area.key}`} title={name} onPress={() => { if (onToggle) onToggle(area.key); else onPick(free); }}
        subtitle={dots(t(`${n} ${plural(n, "магазин", "магазина", "магазинов")}`, `${n} ta do'kon`), chosen > 0 && t(`выбрано ${chosen}`, `${chosen} ta tanlandi`))}
        before={<CheckColumn on={free.length > 0 && chosen === free.length} some={chosen > 0} off={free.length === 0} onPress={() => onPick(free)} label={t(`Вся территория: ${name}`, `Butun hudud: ${name}`)} testID={`area-all-${area.key}`} />}
        chevron={!onToggle ? undefined : row.open ? "up" : "down"}
      />
    </GroupedCell>
  );
});

const ShopCell = React.memo(function ShopCell({ shop, last, on, taken, others, onPick }: { shop: ShopSummary; last: boolean; on: boolean; taken: boolean; /** У кого ещё стоит. */ others: string; onPick: (ids: readonly number[]) => void }) {
  const t = useT();
  const colors = useThemeColors();
  return (
    <GroupedCell first={false} last={last}>
      <View style={{ paddingLeft: Spacing.sm }}>
        <Row
          testID={`shop-${shop.id}`} title={shop.name} dim={taken} subtitle={shop.address || shop.district || shop.city} onPress={() => { if (!taken) onPick([shop.id]); }} checked={on || taken}
          lead={<CheckMark on={on || taken} off={taken} />}
          note={taken ? { text: t("уже в плане на этот день", "shu kunga rejada bor"), color: colors.text.tertiary } : others ? { text: t(`в плане: ${others}`, `rejada: ${others}`), color: colors.status.warningInk } : undefined}
        />
      </View>
    </GroupedCell>
  );
});
