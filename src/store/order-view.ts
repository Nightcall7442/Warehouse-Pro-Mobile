/**
 * Какие заказы фирмы открыты на вкладке «Заказы».
 *
 * Лежит отдельно от экрана: с главной ведут «ждут расчёта: 4» и «ждут вашего
 * решения», а вкладка к тому времени уже открыта и помнит прежний отбор.
 * Через адрес не получалось: второй переход с тем же адресом экран не замечал.
 */
import { create } from "zustand";
import type { CompanyView } from "../lib/company-orders";

interface OrderViewState {
  view: CompanyView;
  /** Только заказы одного человека — со страницы сотрудника. */
  agent: { id: number; name: string } | null;
  show: (view: CompanyView, agent?: OrderViewState["agent"]) => void;
}

export const useOrderView = create<OrderViewState>(set => ({
  view: "all",
  agent: null,
  show: (view, agent = null) => set({ view, agent }),
}));
