/** Что делают с заказом, не открывая правку: отменить, удалить, повторить, перенести срок, показать другому. */
import { useState } from "react";
import { Share } from "react-native";
import { useRouter } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cancelOrder, deleteOrder, getRepeatDraft, setOrderStatus, setPromisedDelivery, type Order } from "../api";
import { useT } from "../i18n";
import { ask } from "../lib/ask";
import { errorText } from "../lib/error-text";
import { haptic } from "../lib/haptics";
import { orderStatusLabel } from "../lib/order-status";
import { repeatParams } from "../lib/repeat-order";
import { ORDER_FIGURES } from "../lib/stale-keys";
import { formatMoney } from "../store/branding";
import { notify } from "../store/toast";

export function useOrderActions(order: Order, refresh: () => void) {
  const t = useT();
  const router = useRouter();
  const client = useQueryClient();
  const { id, status } = order;
  const failed = (e: unknown) => { haptic("error"); notify.error(errorText(e)); };

  /*
    order.cancel снимает только НОВЫЙ заказ — на заказ в обработке он отвечает
    отказом, а кнопка стояла и там. Офис снимает его сменой статуса.
  */
  const cancelling = useMutation({
    mutationFn: async () => { await (status === "new" ? cancelOrder(id) : setOrderStatus(id, "cancelled")); },
    onSuccess: () => { haptic("success"); notify.success(t("Заказ отменён", "Buyurtma bekor qilindi")); refresh(); },
    onError: failed,
  });
  const removing = useMutation({
    mutationFn: () => deleteOrder(id),
    onSuccess: () => {
      haptic("success");
      notify.success(t("Заказ удалён", "Buyurtma o'chirildi"));
      // Сам заказ не перечитываем: его больше нет, и карточка напоследок сказала бы «не найден».
      for (const queryKey of ORDER_FIGURES) void client.invalidateQueries({ queryKey });
      router.back();
    },
    onError: failed,
  });
  /*
    Перенести обещанный срок — то, ради чего магазин звонит агенту: «сегодня не
    успеваем, привезём в понедельник». Отказ — словами сервера: по закрытому
    заказу он объясняет, почему нельзя.
  */
  const promising = useMutation({
    mutationFn: (at: string | null) => setPromisedDelivery(id, at),
    onSuccess: () => { haptic("success"); notify.success(t("Срок сохранён", "Muddat saqlandi")); refresh(); },
    onError: failed,
  });

  /*
    «Повторить»: состав ЭТОГО заказа по сегодняшним ценам и остатку — в
    оформление нового тому же магазину. Заказ отсюда не создаётся: агент видит
    строки, правит и отправляет обычной дорогой. Спрашивается по нажатию, голым
    вызовом: useMutation из эффекта под StrictMode терял ответ.
  */
  const [repeating, setRepeating] = useState(false);
  const repeat = async () => {
    if (repeating) return;
    setRepeating(true);
    try {
      const draft = await getRepeatDraft({ orderId: id });
      if (draft.lines.length === 0) notify.info(t("Товары этого заказа сняты с продажи — наберите заказ заново", "Bu buyurtma mahsulotlari sotuvdan olingan — buyurtmani qaytadan tuzing"));
      router.push({ pathname: "/order/new", params: repeatParams(draft) });
    } catch (e) {
      notify.error(errorText(e));
    } finally {
      setRepeating(false);
    }
  };

  const sure = (title: string, text: string, yes: string, run: () => void) => ask(title, text, [
    { text: t("Нет", "Yo'q"), style: "cancel" },
    { text: yes, style: "destructive", onPress: run },
  ]);

  return {
    repeat, repeating,
    cancel: () => sure(t("Отменить заказ?", "Buyurtmani bekor qilasizmi?"), t("Это действие нельзя отменить.", "Bu amalni qaytarib bo'lmaydi."), t("Да, отменить", "Ha, bekor qilish"), () => cancelling.mutate()),
    cancelling: cancelling.isPending,
    remove: () => sure(t("Удалить заказ?", "Buyurtmani o'chirasizmi?"), t("Заказ будет скрыт из списка. Это действие нельзя отменить.", "Buyurtma ro'yxatdan yashiriladi. Bu amalni qaytarib bo'lmaydi."), t("Да, удалить", "Ha, o'chirish"), () => removing.mutate()),
    removing: removing.isPending,
    promise: (at: string | null) => promising.mutate(at),
    promising: promising.isPending,
    share: () => {
      const shop = order.shopName ?? "—", sum = formatMoney(order.total), state = orderStatusLabel(status), n = order.orderNumber;
      void Share.share({
        title: t(`Заказ ${n}`, `Buyurtma ${n}`),
        message: t(`Заказ ${n}\nМагазин: ${shop}\nСумма: ${sum}\nСтатус: ${state}`, `Buyurtma ${n}\nDo'kon: ${shop}\nSumma: ${sum}\nHolat: ${state}`),
      }).catch(() => {});
    },
  };
}
