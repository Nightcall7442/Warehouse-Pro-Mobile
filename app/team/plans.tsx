/** Планы визитов у директора: те же, что вкладка супервайзера, но поверх «Команды», со стрелкой назад. */
import React from "react";
import { Redirect } from "expo-router";
import { SupervisorPlansView } from "../../src/components/plans/SupervisorPlansView";
import { canSeeAgentMap } from "../../src/lib/tabs";
import { useAuthStore } from "../../src/store/auth";

export default function TeamPlans() {
  const role = useAuthStore(s => s.user?.role);
  if (!role) return null;
  // Чужие визиты сервер отдаёт тем же, кому и карту: директору и супервайзеру.
  return canSeeAgentMap(role) ? <SupervisorPlansView over /> : <Redirect href="/" />;
}
