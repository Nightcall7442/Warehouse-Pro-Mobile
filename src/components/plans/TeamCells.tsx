/** Строки «Планов»: сотрудник с ходом дня, его визиты, кому ещё не назначено. */
import React from "react";
import { View } from "react-native";
import type { Plan, Visitor } from "../../api";
import { useLang, useT } from "../../i18n";
import { clock } from "../../lib/dates";
import { noOrderReasonText, type NoOrderReason } from "../../lib/no-order-reason";
import { plural } from "../../lib/plural";
import { canChange, visitState, type PersonDay, type TeamRow } from "../../lib/team-plans";
import { dots } from "../../lib/text";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Radii, Spacing } from "../../theme";
import { SecureImage } from "../SecureImage";
import { PersonFace } from "../director/PersonFace";
import { CheckColumn, CheckMark } from "../kit/CheckMark";
import { GroupedCell, Row, StatePill } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { ProgressLine } from "../kit/ProgressLine";
import { RouteMark } from "./RouteMark";

export interface TeamHandlers {
  toggle: (personId: number) => void;
  open: (plan: Plan) => void;
  /** Отметить визиты: одного нажатия хватает и на магазин, и на весь день сотрудника. */
  pick: (planIds: readonly number[]) => void;
  assign: (person: { id: number; name: string }) => void;
}

interface CellProps {
  day: string; today: string; on: TeamHandlers;
  /** Идёт выбор — что отмечено; null — обычный просмотр. */
  picked: ReadonlySet<number> | null;
}

export const PersonCell = React.memo(function PersonCell({ row, day, today, picked, on }: CellProps & { row: Extract<TeamRow, { type: "person" }> }) {
  const t = useT();
  const colors = useThemeColors();
  const p: PersonDay = row.person;
  const ahead = day > today;
  const open = p.stops.filter(s => canChange(s.plan, day, today)).map(s => s.plan.id);
  const chosen = picked ? open.filter(id => picked.has(id)).length : 0;
  const amount = t(`${p.total} ${plural(p.total, "визит", "визита", "визитов")}`, `${p.total} ta tashrif`);
  return (
    <GroupedCell first={row.first} last={row.last}>
      <Row
        testID={`plan-person-${p.id}`} title={p.name} onPress={() => on.toggle(p.id)}
        before={picked ? <CheckColumn box={44} on={open.length > 0 && chosen === open.length} some={chosen > 0} off={open.length === 0} onPress={() => on.pick(open)} label={t(`Все визиты: ${p.name}`, `Hamma tashriflar: ${p.name}`)} testID={`pick-all-${p.id}`} /> : undefined}
        lead={picked ? undefined : <PersonFace id={p.id} name={p.name} />}
        subtitle={ahead ? amount : p.lastAt ? t(`последний визит ${clock(p.lastAt)}`, `oxirgi tashrif ${clock(p.lastAt)}`) : p.done > 0 ? null : day === today ? t("визитов ещё не было", "hali tashrif bo'lmadi") : t("ни одного визита", "birorta tashrif yo'q")}
        note={p.postponed > 0 && day === today ? { text: t(`отложено ${p.postponed}`, `${p.postponed} ta keyinga qoldirildi`), color: colors.status.warningInk } : undefined}
        value={ahead ? undefined : t(`${p.done} из ${p.total}`, `${p.done} / ${p.total}`)}
        chevron={row.open ? "up" : "down"}
        below={ahead ? undefined : <View style={{ marginTop: 9 }}><ProgressLine part={p.total ? p.done / p.total : 0} color={p.done === p.total ? colors.status.success : undefined} /></View>}
        accessibilityLabel={dots(p.name, ahead ? amount : t(`пройдено ${p.done} из ${p.total}`, `${p.total} tadan ${p.done} tasi bajarildi`))}
      />
    </GroupedCell>
  );
});

export const TeamVisitCell = React.memo(function TeamVisitCell({ row, day, today, picked, on }: CellProps & { row: Extract<TeamRow, { type: "visit" }> }) {
  const t = useT();
  const lang = useLang();
  const colors = useThemeColors();
  const { plan, n } = row.stop;
  const state = visitState(plan, day, today);
  const free = canChange(plan, day, today);
  const debt = Number(plan.shopDebt ?? 0) || 0;
  const passed = state === "visited";
  const why = passed && !plan.hasOrder && plan.noOrderReason ? noOrderReasonText(plan.noOrderReason as NoOrderReason, plan.noOrderNote, lang) : null;
  const press = picked ? () => { if (free) on.pick([plan.id]); } : () => on.open(plan);
  return (
    <GroupedCell first={false} last={row.last}>
      <View style={{ paddingLeft: Spacing.xs }}>
        <Row
          testID={`plan-visit-${plan.id}`} title={plan.shopName ?? t("Магазин", "Do'kon")} dim={picked !== null && !free} onPress={press} onLongPress={free ? () => on.pick([plan.id]) : undefined} checked={picked ? picked.has(plan.id) : undefined}
          lead={picked ? <CheckMark on={picked.has(plan.id)} off={!free} /> : <RouteMark n={n} status={state === "missed" ? "skipped" : plan.status} />}
          subtitle={dots(passed && clock(plan.visitedAt), plan.shopAddress || t("Адрес не указан", "Manzil ko'rsatilmagan"))}
          note={why ? { text: t("Без заказа", "Buyurtmasiz") + ": " + why.toLowerCase(), color: colors.text.tertiary }
            : !passed && debt > 0 ? { text: t("Долг", "Qarz") + " " + formatMoney(debt), color: colors.status.dangerInk } : undefined}
          side={passed ? (plan.photoUrl ? <SecureImage uri={plan.photoUrl} style={{ width: 40, height: 40, borderRadius: Radii.sm }} resizeMode="cover" /> : plan.hasOrder ? <StatePill tone="success" label={t("Заказ", "Buyurtma")} /> : undefined)
            : state === "missed" ? <StatePill tone="danger" label={t("Пропущен", "O'tkazib yuborildi")} />
            : state === "postponed" ? <StatePill tone="warning" label={t("Отложен", "Keyinga")} /> : undefined}
        />
      </View>
    </GroupedCell>
  );
});

/** Сотрудник, которому на этот день ничего не назначено. */
export const FreeCell = React.memo(function FreeCell({ person, first, last, past, onAssign }: { person: Visitor; first: boolean; last: boolean; past: boolean; onAssign: TeamHandlers["assign"] }) {
  const t = useT();
  return (
    <GroupedCell first={first} last={last}>
      <Row
        testID={`plan-free-${person.id}`} lead={<PersonFace id={person.id} name={person.name} />} title={person.name} titleLines={2}
        subtitle={person.role === "merchandiser" ? t("мерчандайзер", "merchandayzer") : null}
        action={past ? undefined : <MiniButton label={t("Назначить", "Belgilash")} height={36} onPress={() => onAssign(person)} testID={`assign-${person.id}`} />} actionWidth={past ? undefined : 104}
      />
    </GroupedCell>
  );
});
