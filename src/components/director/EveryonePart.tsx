/** Все сотрудники: найти человека и позвонить. */
import React from "react";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getEmployees } from "../../api";
import { useT } from "../../i18n";
import { callPhone } from "../../lib/outside";
import { roleMetaFor, roleOrder } from "../../lib/roles";
import { dots } from "../../lib/text";
import { Failed } from "../home/Overview";
import { Group, Row, RowsSkeleton } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { PersonFace } from "./PersonFace";

export function EveryonePart() {
  const router = useRouter();
  const t = useT();
  const { data, isError } = useQuery({ queryKey: ["employees"], queryFn: getEmployees, retry: false, staleTime: 5 * 60_000 });
  if (!data) return isError ? <Failed whole title={t("Не удалось загрузить сотрудников", "Xodimlar yuklanmadi")} /> : <RowsSkeleton count={8} lead={44} />;
  const names = roleMetaFor(t);
  const people = data.data.filter(e => e.status === "active").sort((a, b) => roleOrder(a.role) - roleOrder(b.role) || a.name.localeCompare(b.name, "ru"));
  return (
    <Group>
      {people.map(e => (
        <Row key={e.id} lead={<PersonFace id={e.id} name={e.name} photo={e.avatar} />} title={e.name} subtitle={dots(names[e.role]?.label ?? e.role, e.phone)}
          action={e.phone ? <MiniButton icon="phone" accessibilityLabel={t(`Позвонить: ${e.name}`, `Qo'ng'iroq: ${e.name}`)} onPress={() => callPhone(e.phone!)} testID={`call-${e.id}`} /> : undefined}
          onPress={() => router.push({ pathname: "/team/[id]", params: { id: String(e.id) } })} />
      ))}
    </Group>
  );
}
