/** Долги магазинов сегодняшнего маршрута: у кого и сколько спросить, пока ты у них. */
import React, { useState } from "react";
import { View } from "react-native";
import type { Plan } from "../../api";
import { useT } from "../../i18n";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Group, IconTile, Row, SectionHead } from "../kit/Group";

const SHOWN = 5;

export function RouteDebts({ plans, onShop }: { plans: readonly Plan[]; onShop: (plan: Plan) => void }) {
  const t = useT();
  const colors = useThemeColors();
  const [all, setAll] = useState(false);
  // Два визита в один магазин — долг один.
  const owing = [...new Map(plans.filter(p => Number(p.shopDebt ?? 0) > 0).map(p => [p.shopId ?? -p.id, p])).values()].sort((a, b) => Number(b.shopDebt) - Number(a.shopDebt));
  const total = owing.reduce((sum, p) => sum + Number(p.shopDebt), 0);
  const shown = all ? owing : owing.slice(0, SHOWN);
  return (
    <View>
      <SectionHead title={t("Долги на маршруте", "Marshrutdagi qarzlar")} count={owing.length > 1 ? formatMoney(total) : undefined} />
      <Group>
        {owing.length === 0 ? <Row lead={<IconTile icon="check" tone="green" size={36} />} titleLines={2} title={t("Все магазины без задолженности", "Hech bir do'konda qarz yo'q")} /> : null}
        {shown.map(p => (
          <Row key={p.id} title={p.shopName ?? t("Магазин", "Do'kon")} value={formatMoney(p.shopDebt)} valueColor={colors.status.dangerInk} onPress={p.shopId ? () => onShop(p) : undefined} />
        ))}
        {owing.length > shown.length ? <Row key="more" title={t(`Ещё ${owing.length - shown.length}`, `Yana ${owing.length - shown.length} ta`)} side={<IconTile icon="chevron-down" size={28} />} onPress={() => setAll(true)} /> : null}
      </Group>
    </View>
  );
}
