/**
 * Правка заказа: строки, скидка и примечание. Экран только показывает.
 *
 * Всё сравнивается с тем, каким заказ был при открытии: в запрос уходит только
 * своё, и правка коллеги, сделанная за это время, остаётся на месте.
 */
import { useCallback, useMemo, useState } from "react";
import { Keyboard } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { getProducts, updateOrder, updateOrderItems, type OrderDetail, type Product } from "../api";
import { useT } from "../i18n";
import { ask } from "../lib/ask";
import { parseStock } from "../lib/cart";
import { errorText } from "../lib/error-text";
import { haptic } from "../lib/haptics";
import { changesOf, discountRate, discountText, editLineTotal, linesOf, setAmount, type EditLine } from "../lib/order-edit";
import { formatQty } from "../lib/units";
import { notify } from "../store/toast";
import { useHardwareBack } from "./useHardwareBack";
import { useLeaveGuard } from "./useLeaveGuard";

export function useOrderEdit(order: OrderDetail, { onDone, refresh }: { onDone: () => void; refresh: () => void }) {
  const t = useT();
  const [before] = useState(() => ({ lines: linesOf(order), notes: order.notes ?? "", percent: discountText(order), rate: discountRate(order) }));
  const [lines, setLines] = useState(before.lines);
  const [notes, setNotes] = useState(before.notes);
  const [percent, setPercent] = useState(before.percent);

  /*
    Каталог — магазина этого заказа: новую строку сервер оценит по его ценам и
    ступеням (или по прайс-листу заказа), и называть агенту надо их же. На
    каждую правку — заново: остаток после сохранённой уже другой.
  */
  const shopId = order.shop?.id, listId = order.priceListId ?? undefined;
  const catalog = useQuery<Product[]>({ queryKey: ["catalog", "orderEdit", shopId ?? 0, listId ?? 0], queryFn: () => getProducts(undefined, shopId, listId), retry: false, gcTime: 0 });
  /** Каталог глазами этого заказа: у своих строк цена из заказа, а к остатку прибавлено то, что под него уже отложено. */
  const goods = useMemo(() => {
    const own = new Map(before.lines.map(l => [l.product.id, l]));
    return catalog.data?.map(p => {
      const line = own.get(p.id);
      if (!line) return p;
      const stock = parseStock(p.available);
      return { ...p, unitPrice: line.product.unitPrice, tiers: null, basePrice: undefined, markdown: null, available: stock === null ? null : String(stock + line.was) };
    });
  }, [catalog.data, before]);
  const byId = useMemo(() => new Map((goods ?? []).map(p => [p.id, p])), [goods]);
  /** Товар строки — со свежим остатком и упаковкой; каталога нет — каким он был в заказе. */
  const productOf = (l: EditLine): Product => byId.get(l.product.id) ?? l.product;

  // Правки — от прежнего состояния: два быстрых «+» подряд — это плюс два.
  const put = useCallback((product: Product, amount: number) => setLines(was => setAmount(was, product, () => amount)), []);
  const bump = useCallback((product: Product, delta: number) => setLines(was => setAmount(was, product, n => {
    const stock = parseStock(product.available);
    return delta > 0 && stock !== null ? Math.max(n, Math.min(n + delta, stock)) : n + delta;
  })), []);

  const kept = lines.filter(l => l.amount > 0);
  const changes = changesOf(lines);
  const dirty = changes.length > 0 || notes !== before.notes || percent !== before.percent;
  const rate = percent === before.percent ? before.rate : (Number(percent) || 0) / 100;
  // До тийина, как округлит сервер: 855 416,487 — не сумма.
  const total = Math.round(lines.reduce((sum, l) => sum + editLineTotal(l), 0) * (1 - rate) * 100) / 100;
  const short = lines.find(l => { const stock = parseStock(productOf(l).available); return l.amount > l.was && stock !== null && l.amount > stock; });
  /** Почему сохранить нельзя — словами рядом с кнопкой. */
  const blocked = short ? t(`«${short.product.name}»: на складе ${formatQty(Number(productOf(short).available))}, в заказе ${formatQty(short.amount)}`, `«${short.product.name}»: omborda ${formatQty(Number(productOf(short).available))}, buyurtmada ${formatQty(short.amount)}`) : null;

  const save = useMutation({
    mutationFn: async () => {
      /*
        Скидка и примечание сравниваются ещё и с тем, что в заказе сейчас: если
        в прошлый раз они ушли, а на составе связь оборвалась, второй раз их не
        шлём.
      */
      const own: { notes?: string; discount?: string } = {};
      if (notes !== before.notes && notes !== (order.notes ?? "")) own.notes = notes;
      if (percent !== before.percent && percent !== discountText(order)) own.discount = String(Number(percent) || 0);
      // Сначала скидка, потом состав: процент сервер держит и при новом составе.
      if (Object.keys(own).length > 0) await updateOrder(order.id, own);
      if (changes.length > 0) await updateOrderItems(order.id, changes);
    },
    onSuccess: () => { haptic("success"); notify.success(t("Заказ обновлён", "Buyurtma yangilandi")); onDone(); },
    onError: (e: Error) => { haptic("error"); notify.error(errorText(e)); },
    onSettled: refresh,
  });

  const empty = () => ask(t("Пустой заказ", "Bo'sh buyurtma"), t("В заказе должна остаться хотя бы одна позиция. Если заказ не нужен — отмените его целиком.", "Buyurtmada kamida bitta pozitsiya qolishi kerak. Buyurtma kerak bo'lmasa — uni butunlay bekor qiling."));
  const drop = (l: EditLine) => { if (kept.length === 1 && l.amount > 0) empty(); else put(l.product, 0); };
  const submit = () => {
    if (kept.length === 0) { empty(); return; }
    if (!dirty) { onDone(); return; }
    Keyboard.dismiss();
    save.mutate();
  };

  useLeaveGuard(dirty || save.isPending, { title: t("Закрыть без сохранения?", "Saqlamasdan yopasizmi?"), text: t("Изменения в заказе пропадут.", "Buyurtmadagi o'zgarishlar yo'qoladi.") });
  const cancel = () => {
    // Запрос уже ушёл: закрыть сейчас — не узнать, сохранилось ли.
    if (save.isPending) return;
    if (!dirty) { onDone(); return; }
    ask(t("Закрыть без сохранения?", "Saqlamasdan yopasizmi?"), t("Изменения в заказе пропадут.", "Buyurtmadagi o'zgarishlar yo'qoladi."), [
      { text: t("Остаться", "Qolish"), style: "cancel" },
      { text: t("Закрыть", "Yopish"), style: "destructive", onPress: onDone },
    ]);
  };
  useHardwareBack(true, cancel);

  return {
    lines, kept, productOf, put, bump, drop,
    notes, setNotes, percent, setPercent,
    catalog, goods, values: useMemo(() => new Map(lines.map(l => [l.product.id, l.amount])), [lines]),
    total, changed: changes.length > 0 || rate !== before.rate, dirty, blocked,
    saving: save.isPending, submit, cancel,
  };
}
