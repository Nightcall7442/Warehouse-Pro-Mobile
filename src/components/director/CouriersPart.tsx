/** Курьеры: сколько довезли, сколько денег собрали. */
import React, { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getTeamCouriers, type KpiPeriod } from "../../api";
import { useT } from "../../i18n";
import { money } from "../../lib/monthly-plan";
import { plural } from "../../lib/plural";
import { dots } from "../../lib/text";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { Failed } from "../home/Overview";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, Row, RowsSkeleton } from "../kit/Group";
import { FilterChips } from "../kit/Segmented";
import { PersonFace } from "./PersonFace";

export function CouriersPart() {
  const router = useRouter();
  const t = useT();
  const colors = useThemeColors();
  const [span, setSpan] = useState<KpiPeriod>("week");
  const { data, isError } = useQuery({ queryKey: ["teamCouriers", span], queryFn: () => getTeamCouriers(span), retry: false });
  return (
    <View>
      <View style={{ marginHorizontal: -Spacing.lg }}>
        <FilterChips testID="couriers-span" value={span} onChange={setSpan} items={[
          { key: "week", label: t("Неделя", "Hafta") }, { key: "month", label: t("Месяц", "Oy") }, { key: "quarter", label: t("Квартал", "Chorak") },
        ]} />
      </View>
      {!data ? (isError ? <Failed whole title={t("Не удалось загрузить курьеров", "Kuryerlar yuklanmadi")} /> : <RowsSkeleton count={3} lead={44} />)
        : data.length === 0 ? <Group><EmptyNote compact icon="truck" title={t("Курьеров пока нет", "Hali kuryer yo'q")} /></Group>
        : (
          <Group>
            {[...data].sort((a, b) => b.delivered - a.delivered).map(c => (
              <Row key={c.courierId} lead={<PersonFace id={c.courierId} name={c.courierName} />} title={c.courierName}
                subtitle={dots(t(`${c.delivered} ${plural(c.delivered, "доставка", "доставки", "доставок")}`, `${c.delivered} ta yetkazish`), c.returned > 0 ? t(`с возвратом ${c.returned}`, `qaytarish bilan ${c.returned}`) : null)}
                note={c.failed > 0 ? { text: t(`сорвано: ${c.failed}`, `yetkazilmadi: ${c.failed}`), color: colors.status.dangerInk } : undefined}
                value={money(c.deliveredAmount)} onPress={() => router.push({ pathname: "/team/[id]", params: { id: String(c.courierId) } })} />
            ))}
          </Group>
        )}
    </View>
  );
}
