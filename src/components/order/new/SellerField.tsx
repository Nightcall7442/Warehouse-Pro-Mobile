/**
 * За кем числится продажа.
 *
 * По ней считают норму и комиссию. На сайте директор это выбирает, а заказ с
 * телефона всегда уходил на него самого: агент магазина оставался без продажи.
 * Агент продаёт только за себя — ему поле не показывают.
 */
import React from "react";
import { useQuery } from "@tanstack/react-query";
import { getAgentsList, type AgentSummary } from "../../../api";
import { useOfflineCopy } from "../../../hooks/useOfflineCopy";
import { useT } from "../../../i18n";
import { isOversight } from "../../../lib/tabs";
import { useAuthStore } from "../../../store/auth";
import { ChoiceField } from "../../kit/ChoiceField";
import { Group, IconTile, Row } from "../../kit/Group";
import { MiniButton } from "../../kit/MiniButton";

const ME = "me";
const NOBODY: AgentSummary[] = [];

export function SellerField({ value, onChange, shopAgentId }: {
  /** null — за тем, кто оформляет. */
  value: AgentSummary | null;
  onChange: (who: AgentSummary | null) => void;
  /** За кем закреплён магазин: подсказка в списке, а не выбор за человека. */
  shopAgentId?: number | null;
}) {
  const t = useT();
  const me = useAuthStore(s => s.user);
  const may = isOversight(me?.role);
  const { data: live, errorUpdateCount, isFetching, refetch } = useQuery({ queryKey: ["sellers"], queryFn: getAgentsList, enabled: may, retry: false, staleTime: 5 * 60_000 });
  const { data: agents = NOBODY } = useOfflineCopy<AgentSummary[]>("sellers", live);
  if (!may || !me) return null;
  // Выбранный остаётся в списке, даже если список не пришёл: иначе продолженный черновик молча стал бы «вы».
  const others = [...(value && !agents.some(a => a.id === value.id) ? [value] : NOBODY), ...agents].filter(a => a.id !== me.id);
  if (others.length === 0) {
    if (live || errorUpdateCount === 0) return null;
    // Список не пришёл, и запасного нет: заказ уйдёт на того, кто оформляет, — молча это не делаем.
    return (
      <Group>
        <Row
          testID="order-seller-lost" lead={<IconTile icon="wifi-off" tone="amber" />} titleLines={2} subtitleLines={2}
          title={t("Продажа засчитается вам", "Sotuv sizga hisoblanadi")} subtitle={t("Сотрудники не загрузились — выбрать другого нельзя", "Xodimlar yuklanmadi — boshqasini tanlab bo'lmaydi")}
          action={<MiniButton icon="refresh-cw" accessibilityLabel={t("Повторить", "Qayta urinish")} busy={isFetching} onPress={() => { void refetch(); }} />}
        />
      </Group>
    );
  }
  return (
    <ChoiceField
      testID="order-seller" label={t("Продажа засчитывается", "Sotuv hisobga olinadi")} value={value ? String(value.id) : ME}
      items={[
        { key: ME, label: t(`${me.name} (вы)`, `${me.name} (siz)`) },
        ...others.map(a => ({ key: String(a.id), label: a.name, note: a.id === shopAgentId ? t("Ведёт этот магазин", "Bu do'konni yuritadi") : undefined })),
      ]}
      onChange={key => onChange(others.find(a => String(a.id) === key) ?? null)}
      hint={t("По этому выбору считаются KPI и комиссия", "Shu tanlov bo'yicha KPI va komissiya hisoblanadi")}
    />
  );
}
