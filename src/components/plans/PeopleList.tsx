/** Выбрать сотрудника: агенты и мерчандайзеры, у кого сколько уже стоит на этот день. */
import React, { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import type { Visitor } from "../../api";
import { useVisitors } from "../../hooks/useVisitors";
import { useT } from "../../i18n";
import { errorText } from "../../lib/error-text";
import { plural } from "../../lib/plural";
import { dots } from "../../lib/text";
import { Spacing } from "../../theme";
import { PersonFace } from "../director/PersonFace";
import { CheckMark } from "../kit/CheckMark";
import { EmptyNote } from "../kit/EmptyNote";
import { GroupedCell, Row, RowsSkeleton } from "../kit/Group";
import { SearchField } from "../kit/SearchField";

/** Меньше — видно и так, поиск только занимает место. */
const SEARCH_FROM = 9;

export function PeopleList({ value, onPick, except, load }: {
  value: number | null; onPick: (person: Visitor) => void;
  /** У кого визит стоит сейчас. */
  except?: number;
  /** Сколько визитов у человека на этот день; не знаем — ничего не пишем. */
  load?: ReadonlyMap<number, number>;
}) {
  const t = useT();
  const { data, error, refetch, isError } = useVisitors();
  const [search, setSearch] = useState("");
  const people = useMemo(() => (data ?? []).filter(p => p.id !== except), [data, except]);
  const found = useMemo(() => {
    const words = search.trim().toLowerCase();
    return words ? people.filter(p => p.name.toLowerCase().includes(words)) : people;
  }, [people, search]);

  if (!data) {
    return isError
      ? <EmptyNote compact icon="wifi-off" tone="amber" title={t("Сотрудники не загрузились", "Xodimlar yuklanmadi")} text={errorText(error)} action={t("Повторить", "Qayta urinish")} onAction={() => { void refetch(); }} />
      : <View style={{ paddingHorizontal: Spacing.lg }}><RowsSkeleton count={5} /></View>;
  }
  return (
    <View style={{ flex: 1 }}>
      {people.length >= SEARCH_FROM ? <SearchField value={search} onChange={setSearch} placeholder={t("Имя сотрудника", "Xodim ismi")} testID="people-search" /> : null}
      <FlatList
        data={found} keyExtractor={p => String(p.id)} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: Spacing.lg }}
        keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} initialNumToRender={14}
        ListEmptyComponent={<EmptyNote compact icon="users" title={people.length === 0 ? t("Больше назначить некому", "Boshqa xodim yo'q") : t("Никого не нашлось", "Hech kim topilmadi")} />}
        renderItem={({ item: p, index }) => {
          const n = load?.get(p.id) ?? 0;
          // Рядом с должностью «на этот день» уже не помещается.
          const merch = p.role === "merchandiser";
          return (
            <GroupedCell first={index === 0} last={index === found.length - 1}>
              <Row
                testID={`person-${p.id}`} lead={<PersonFace id={p.id} name={p.name} size={40} />} title={p.name} onPress={() => onPick(p)} checked={p.id === value} side={<CheckMark on={p.id === value} box={24} />}
                subtitle={merch
                  ? dots(t("мерчандайзер", "merchandayzer"), load && (n > 0 ? t(`${n} ${plural(n, "визит", "визита", "визитов")}`, `${n} ta tashrif`) : t("свободно", "bo'sh")))
                  : load && (n > 0 ? t(`${n} ${plural(n, "визит", "визита", "визитов")} на этот день`, `shu kunga ${n} ta tashrif`) : t("на этот день свободно", "shu kun bo'sh"))}
              />
            </GroupedCell>
          );
        }}
      />
    </View>
  );
}
