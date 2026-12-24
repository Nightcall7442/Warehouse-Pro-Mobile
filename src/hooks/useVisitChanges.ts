import { Alert } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { movePlans, removePlans, type Plan } from "../api";
import { useT } from "../i18n";
import { errorText } from "../lib/error-text";
import { plural } from "../lib/plural";
import { VISIT_FIGURES } from "../lib/stale-keys";
import { notify } from "../store/toast";

/** Больше за один раз сервер не берёт. */
const MAX_VISITS = 500;

export type MoveTo = { planDate: string } | { agentId: number };

/**
 * Перенести, передать, снять визиты — из окна визита и из выбора галочками.
 *
 * Сервер двигает только назначенное и с сегодняшнего дня; сколько осталось на
 * месте и почему — говорим словами, а не одним «Готово».
 */
export function useVisitChanges(onDone: () => void) {
  const t = useT();
  const qc = useQueryClient();
  const settled = () => { for (const queryKey of VISIT_FIGURES) void qc.invalidateQueries({ queryKey }); };
  const failed = (e: unknown) => notify.error(errorText(e));
  const say = (parts: (string | null)[], whole: boolean) => {
    const text = parts.filter(Boolean).join(". ");
    if (whole) notify.success(text); else notify.info(text);
    onDone();
  };

  const move = useMutation({
    mutationFn: ({ plans, to }: { plans: readonly Plan[]; to: MoveTo }) => movePlans({ planIds: plans.map(p => p.id), ...to }),
    onSuccess: ({ moved, skipped }, { to }) => say([
      moved === 0 ? null : "planDate" in to ? t(`Перенесено визитов: ${moved}`, `Ko'chirildi: ${moved} ta tashrif`) : t(`Передано визитов: ${moved}`, `Berildi: ${moved} ta tashrif`),
      skipped === 0 ? null : t(`Остались на месте: ${skipped} — эти магазины там уже стоят в плане`, `Joyida qoldi: ${skipped} ta — bu do'konlar u yerda rejada bor`),
    ], skipped === 0),
    onError: failed,
    onSettled: settled,
  });
  const remove = useMutation({
    mutationFn: (plans: readonly Plan[]) => removePlans(plans.map(p => p.id)),
    onSuccess: ({ removed, kept }) => say([
      removed === 0 ? null : t(`Снято визитов: ${removed}`, `Olib tashlandi: ${removed} ta tashrif`),
      kept === 0 ? null : t(`Остались: ${kept} — они уже отмечены`, `Qoldi: ${kept} ta — ular allaqachon belgilangan`),
    ], kept === 0),
    onError: failed,
    onSettled: settled,
  });

  const tooMany = (n: number) => {
    if (n > MAX_VISITS) notify.info(t(`За раз — не больше ${MAX_VISITS} визитов`, `Bir martada ${MAX_VISITS} tadan ko'p emas`));
    return n > MAX_VISITS;
  };
  const askRemove = (plans: readonly Plan[]) => {
    const n = plans.length;
    if (tooMany(n)) return;
    Alert.alert(
      n === 1 ? t("Снять визит?", "Tashrif olib tashlansinmi?") : t(`Снять ${n} ${plural(n, "визит", "визита", "визитов")}?`, `${n} ta tashrif olib tashlansinmi?`),
      n === 1 ? t(`«${plans[0].shopName ?? ""}» пропадёт из плана сотрудника.`, `«${plans[0].shopName ?? ""}» xodim rejasidan yo'qoladi.`) : t("Они пропадут из плана сотрудников.", "Ular xodimlar rejasidan yo'qoladi."),
      [
        { text: t("Отмена", "Bekor"), style: "cancel" },
        { text: t("Снять", "Olib tashlash"), style: "destructive", onPress: () => remove.mutate(plans) },
      ],
    );
  };

  return { move: (plans: readonly Plan[], to: MoveTo) => { if (!tooMany(plans.length)) move.mutate({ plans, to }); }, moving: move.isPending, askRemove, removing: remove.isPending };
}
