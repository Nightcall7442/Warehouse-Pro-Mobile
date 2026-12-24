/**
 * Окно визитов супервайзера: что с визитом, перенести его, передать, снять.
 *
 * Нажатие на визит не делало ничего, а ошибочно назначенное с телефона было не
 * убрать. Шаги меняются внутри одного окна: второе поверх первого iPhone не
 * показывает, пока первое закрывается.
 */
import React, { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { Plan, Visitor } from "../../api";
import type { useVisitChanges } from "../../hooks/useVisitChanges";
import { useLang, useT } from "../../i18n";
import { dayMonth, dayName } from "../../lib/dates";
import { plural } from "../../lib/plural";
import { canChange, dayDate } from "../../lib/team-plans";
import { dots } from "../../lib/text";
import { Spacing } from "../../theme";
import { MiniButton } from "../kit/MiniButton";
import { Sheet } from "../kit/Sheet";
import { DayChips } from "./DayChips";
import { PeopleList } from "./PeopleList";
import { VisitFacts } from "./VisitFacts";

export interface VisitJob { key: number; plans: readonly Plan[]; step: "visit" | "day" | "person" }

export function VisitWindow({ job, visible, day, today, load, changes, onClose }: {
  job: VisitJob; visible: boolean; day: string; today: string;
  /** Сколько визитов у кого в этот день — видно, кому добавлять. */
  load?: ReadonlyMap<number, number>;
  changes: ReturnType<typeof useVisitChanges>;
  onClose: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const [step, setStep] = useState(job.step);
  const [to, setTo] = useState<string | null>(null);
  const [who, setWho] = useState<Visitor | null>(null);
  const { plans } = job;
  const n = plans.length;
  const one = n === 1 ? plans[0] : null;
  const owners = new Set(plans.map(p => p.agentId));
  const when = (d: string) => `${dayName(dayDate(d), lang)}, ${dayMonth(dayDate(d), lang)}`;
  // С выбора «закрыть» возвращает к визиту, если пришли от него.
  const close = () => { if (step !== job.step) setStep(job.step); else onClose(); };
  const many = (ru: string, uz: string) => t(`${ru} ${n} ${plural(n, "визит", "визита", "визитов")}`, `${n} ta tashrifni ${uz}`);

  const footer = step === "day" ? (
    <MiniButton testID="visit-move" height={50} tone="solid" icon="calendar" busy={changes.moving} disabled={!to} onPress={() => changes.move(plans, { planDate: to! })}
      label={to ? t(`Перенести: ${when(to)}`, `Ko'chirish: ${when(to)}`) : t("Выберите день", "Kunni tanlang")} />
  ) : step === "person" ? (
    <MiniButton testID="visit-give" height={50} tone="solid" icon="user-check" busy={changes.moving} disabled={!who} onPress={() => changes.move(plans, { agentId: who!.id })}
      label={who ? t(`Передать: ${who.name}`, `Berish: ${who.name}`) : t("Выберите сотрудника", "Xodimni tanlang")} />
  ) : one && canChange(one, day, today) ? (
    <View style={{ flexDirection: "row", gap: Spacing.sm }}>
      <MiniButton grow height={48} icon="calendar" label={t("Перенести", "Ko'chirish")} onPress={() => setStep("day")} />
      <MiniButton grow height={48} icon="user" label={t("Передать", "Berish")} onPress={() => setStep("person")} />
      <MiniButton height={48} tone="danger" icon="trash-2" accessibilityLabel={t("Снять визит", "Tashrifni olib tashlash")} busy={changes.removing} onPress={() => changes.askRemove(plans)} style={{ width: 54 }} testID="visit-remove" />
    </View>
  ) : null;

  return (
    <Sheet
      testID="visit-window" visible={visible} onClose={close} locked={step !== job.step} tall={step === "person"} scroll={step !== "person"} footer={footer}
      title={step === "visit" ? one?.shopName ?? t("Визит", "Tashrif")
        : step === "day" ? (one ? t("На какой день", "Qaysi kunga") : many("Перенести", "ko'chirish")) // i18n-ignore: пара рядом
        : one ? t("Кому передать", "Kimga berilsin") : many("Передать", "berish") // i18n-ignore: пара рядом
      }
      subtitle={step === "visit" ? dots(one?.agentName, when(day)) : step === "day" ? t("Сотрудник получит уведомление", "Xodimga xabar boradi") : t("Уведомление придёт обоим", "Ikkalasiga ham xabar boradi")}
    >
      {step === "day" ? <DayChips wrap value={to} today={today} around={day} except={day} onChange={setTo} />
        : step === "person" ? <PeopleList value={who?.id ?? null} onPick={setWho} except={owners.size === 1 ? [...owners][0] : undefined} load={load} />
        : one ? <VisitFacts plan={one} day={day} today={today} onShop={() => { onClose(); router.push({ pathname: "/shop/[id]", params: { id: String(one.shopId) } }); }} /> : null}
    </Sheet>
  );
}
