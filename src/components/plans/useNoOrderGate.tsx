import { useCallback, useRef, useState, type ReactNode } from "react";
import { useRouter } from "expo-router";
import { useAuthStore } from "../../store/auth";
import { useOfflineStore } from "../../store/offline";
import type { NoOrderChoice, Plan } from "../../api";
import { visitHasOrder } from "../../lib/no-order-gate";
import { NoOrderReasonSheet } from "./NoOrderReasonSheet";

type Visit = Pick<Plan, "hasOrder" | "shopId" | "shopName">;
type Proceed = (choice?: NoOrderChoice) => void;

/**
 * Ворота закрытия визита: заказ есть — пропускают сразу, нет — спрашивают
 * причину. proceed получает выбор (или ничего, если заказ был) и сам зовёт
 * нужное — отметку, камеру, очередь.
 *
 * Очередь заказов читается в момент нажатия, а не подпиской: шторка решается
 * один раз, на касание «Готово».
 */
export function useNoOrderGate(): { ask: (plan: Visit, proceed: Proceed) => void; sheet: ReactNode } {
  const router = useRouter();
  const count = useRef(0);
  // Закрытая шторка ещё едет вниз, поэтому «о ком спрашиваем» живёт дольше, чем «открыта».
  const [asked, setAsked] = useState<{ id: number; plan: Visit; proceed: Proceed } | null>(null);
  const [open, setOpen] = useState(false);

  const ask = useCallback((plan: Visit, proceed: Proceed) => {
    const { user } = useAuthStore.getState();
    // Мерчандайзера не касается — как в вебе: его визит закрывается отчётом о полке.
    if (user?.role === "merchandiser" || visitHasOrder(plan, useOfflineStore.getState().orders, user?.id)) {
      proceed();
      return;
    }
    count.current += 1;
    setAsked({ id: count.current, plan, proceed });
    setOpen(true);
  }, []);

  const shopId = asked?.plan.shopId;
  const sheet = asked ? (
    <NoOrderReasonSheet
      key={asked.id}
      visible={open}
      shopName={asked.plan.shopName}
      onCancel={() => setOpen(false)}
      onOrder={shopId ? () => {
        setOpen(false);
        router.push({ pathname: "/order/new", params: { shopId: String(shopId), shopName: asked.plan.shopName ?? "" } });
      } : undefined}
      onConfirm={choice => { setOpen(false); asked.proceed(choice); }}
    />
  ) : null;

  return { ask, sheet };
}
