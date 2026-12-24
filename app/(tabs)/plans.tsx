// Планы визитов: начальнику — команда, всем остальным — их собственный маршрут.
import { Redirect } from "expo-router";
import { useAuthStore } from "../../src/store/auth";
import { SupervisorPlansView } from "../../src/components/plans";

/*
  Планы чужих людей сервер отдаёт только супервайзеру и директору
  (agent-router.ts: listAgents, listShopsForPlan, createPlan — supervisorQuery).
  Оператора сюда пускать нельзя: каждый запрос вернулся бы отказом.

  У агента здесь был второй «План» — свой список, свои кнопки, свои ошибки:
  отметка на одном экране не была видна на другом. Маршрут теперь один.
*/
export default function PlansScreen() {
  const role = useAuthStore(s => s.user?.role);
  return role === "supervisor" || role === "ceo" ? <SupervisorPlansView /> : <Redirect href="/(tabs)/plan" />;
}
