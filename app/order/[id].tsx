import { useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Share,
  Alert,
} from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Feather from "@expo/vector-icons/Feather";
import { notify } from "../../src/store/toast";
import { haptic } from "../../src/lib/haptics";
import {
  getOrderById,
  cancelOrder,
  deleteOrder,
  updateOrder,
  updateOrderItems,
  setOrderStatus,
  setPromisedDelivery,
  getProducts,
  getRepeatDraft,
  type OrderDetail,
} from "../../src/api";
import { repeatParams } from "../../src/lib/repeat-order";
import {
  Radii,
} from "../../src/theme";
import { useThemeColors } from "../../src/store/theme";
import { isRetryableError } from "../../src/store/offline";
import { PressableScale } from "../../src/components/Animated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  fmt,
  money,
  makeStyles,
} from "../../src/components/order/OrderStyles";
import { LoadingState, PipelineBanner } from "../../src/components/order/OrderInfo";
import { OrderInfoCard } from "../../src/components/order/OrderInfo";
import { OrderItemsList, OrderFinancialSummary } from "../../src/components/order/OrderItems";
import { OrderActions } from "../../src/components/order/OrderActions";
import { OrderEditModal, type OrderChange } from "../../src/components/order/OrderEditModal";
import { OrderComments } from "../../src/components/order/OrderComments";
import { DeliveryFailures } from "../../src/components/order/DeliveryFailures";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { StaleNote } from "../../src/components/StaleNote";
import { PromisedDelivery } from "../../src/components/order/PromisedDelivery";
import { canMovePromise } from "../../src/lib/promised-delivery";
import { Card } from "../../src/components/ui";
import { Spacing } from "../../src/theme";
import { errorText } from "../../src/lib/error-text";
import { orderStatusLabel } from "../../src/lib/order-status";
import { useLang, useT } from "../../src/i18n";
import { useAuthStore } from "../../src/store/auth";
import { isOffice } from "../../src/lib/tabs";
import { ORDER_FIGURES } from "../../src/lib/stale-keys";
import { usePullRefresh } from "../../src/hooks/usePullRefresh";
import { HoldDecision } from "../../src/components/order/HoldDecision";

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const user = useAuthStore(st => st.user);
  const office = isOffice(user?.role);
  // Курьер заказ только читает: правку, отмену, срок и переписку сервер держит за продающими.
  const acts = user?.role !== "courier";
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const styles = makeStyles(colors, insets.top, insets.bottom);
  const t = useT();
  const lang = useLang();
  const queryClient = useQueryClient();
  const fadeIn = useSharedValue(0);

  // Ошибка не подменяется. Раньше queryFn ловил ЛЮБУЮ и превращал её в «Заказ
  // не найден» — вместе с обрывом связи, таймаутом и перезапуском сервера.
  // Агент на слабой связи открывал свой же заказ и читал, что заказа нет, а
  // ниже — что его, возможно, удалили или лишили прав. Он звонил в офис вместо
  // того, чтобы просто повторить.
  const { data: order, isLoading, isError, error, dataUpdatedAt, refetch } = useQuery<OrderDetail | null>({
    queryKey: ["order", id],
    queryFn: () => getOrderById(Number(id)),
    enabled: !!id,
    staleTime: 30_000,
  });
  // Кружок — только когда тянут: на isFetching он выезжал сам при каждом возврате на экран.
  const { control } = usePullRefresh(() => refetch());
  // Заказ стоит и в списках, и в сводках: изменился здесь — перечитать везде.
  const refresh = () => { for (const queryKey of [["order", id], ...ORDER_FIGURES]) void queryClient.invalidateQueries({ queryKey }); };

  /*
    order.cancel снимает только НОВЫЙ заказ — на заказ в обработке он отвечает
    отказом, а кнопка стояла и там. Офис снимает его сменой статуса.
  */
  const cancelMutation = useMutation({
    mutationFn: async () => { await (order?.status === "new" ? cancelOrder(Number(id)) : setOrderStatus(Number(id), "cancelled")); },
    onSuccess: () => {
      haptic("success");
      notify.success(t("Заказ отменён", "Buyurtma bekor qilindi"));
      refresh();
    },
    onError: (e) => { haptic("error"); notify.error(errorText(e)); },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteOrder(Number(id)),
    onSuccess: () => {
      haptic("success");
      notify.success(t("Заказ удалён", "Buyurtma o'chirildi"));
      // Сам заказ не перечитываем: его больше нет, и карточка напоследок сказала бы «не найден».
      for (const queryKey of ORDER_FIGURES) void queryClient.invalidateQueries({ queryKey });
      router.back();
    },
    onError: (e) => { haptic("error"); notify.error(errorText(e)); },
  });

  const [showEditModal, setShowEditModal] = useState(false);
  // Черновик повтора спрашивается по нажатию, голым вызовом: свежие цены и
  // остаток нужны ровно тогда, когда попросили, а useMutation из эффекта
  // под StrictMode терял ответ.
  const [repeating, setRepeating] = useState(false);
  const saveMutation = useMutation({
    /*
      Одно «Сохранить» на обе вкладки. Кнопок было две, и каждая закрывала окно
      вместе с несохранённым на соседней: поправил скидку, сохранил состав —
      скидки как не было.

      Скидка с заметкой первыми: они ставятся как есть, и если после них состав
      не прошёл, повтор всего целиком ничего не портит.
    */
    mutationFn: async ({ items, details }: OrderChange) => {
      if (details) await updateOrder(Number(id), details);
      if (items.length > 0) await updateOrderItems(Number(id), items);
    },
    onSuccess: () => {
      haptic("success");
      notify.success(t("Заказ обновлён", "Buyurtma yangilandi"));
      // Окно оставалось открытым с прежним составом: второе «Сохранить» слало
      // те же добавленные строки ещё раз.
      setShowEditModal(false);
    },
    onError: (e) => { haptic("error"); notify.error(errorText(e)); },
    onSettled: refresh,
  });

  /*
    Каталог для добавления товара.

    Грузится только когда его попросили: окно правки открывают ради количества
    гораздо чаще, чем ради нового товара, а позиций у организации сотни.
    Отказ виден словами и с «Повторить»: он гасился в пустой список, и окно
    крутило колесо ожидания, пока его не закроют.
  */
  const [needCatalog, setNeedCatalog] = useState(false);
  const { data: catalog, isError: catalogFailed, isFetching: catalogLoading, refetch: loadCatalog } = useQuery({
    queryKey: ["catalog", "orderEdit", order?.shop?.id ?? 0, order?.priceListId ?? 0],
    // Цены — магазина и прайс-листа заказа: те же, что подставит сервер новой
    // строке. Есть у заказа свой список — сервер берёт цену только из него.
    queryFn: () => getProducts(undefined, order?.shop?.id, order?.priceListId),
    enabled: needCatalog,
    retry: false,
  });

  /*
    Перенести обещанный срок.

    Ровно та возможность, ради которой магазин звонит агенту: «сегодня не
    успеваем — привезём в понедельник». Через правку заказа этого было бы
    не сделать: она открыта только офису.

    Отказ показываем словами сервера: по закрытому заказу он объясняет,
    почему нельзя, и своя выдумка на этом месте была бы хуже.
  */
  const promiseMutation = useMutation({
    mutationFn: (v: string | null) => setPromisedDelivery(Number(id), v),
    onSuccess: () => {
      haptic("success");
      notify.success(t("Срок сохранён", "Muddat saqlandi"));
      refresh();
    },
    onError: (e) => { haptic("error"); notify.error(errorText(e)); },
  });

  useEffect(() => {
    if (order) {
      fadeIn.value = withTiming(1, { duration: 350 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order]);

  const fadeInStyle = useAnimatedStyle(() => ({
    opacity: fadeIn.value,
  }));

  function handleShare() {
    if (!order) return;
    const shop = order.shopName ?? "—";
    const total = money(order.total);
    const status = orderStatusLabel(order.status);
    Share.share({
      title: t(`Заказ #${order.orderNumber}`, `Buyurtma #${order.orderNumber}`),
      message: t(`Заказ #${order.orderNumber}\nМагазин: ${shop}\nСумма: ${total}\nСтатус: ${status}`, `Buyurtma #${order.orderNumber}\nDo'kon: ${shop}\nSumma: ${total}\nHolat: ${status}`),
    });
  }

  /*
    «Повторить»: состав ЭТОГО заказа по сегодняшним ценам и остатку
    (order.repeatDraft по orderId) — в оформление нового заказа тому же
    магазину. Заказ отсюда не создаётся: агент видит корзину, правит и
    отправляет обычной дорогой, со всеми проверками сервера.
  */
  async function handleRepeat() {
    if (repeating) return;
    setRepeating(true);
    try {
      const d = await getRepeatDraft({ orderId: Number(id) });
      if (d.lines.length === 0) {
        notify.info(t("Товары этого заказа сняты с продажи — наберите заказ заново", "Bu buyurtma mahsulotlari sotuvdan olingan — buyurtmani qaytadan tuzing"));
      }
      router.push({ pathname: "/order/new", params: repeatParams(d) });
    } catch (e) {
      notify.error(errorText(e));
    } finally {
      setRepeating(false);
    }
  }

  function handleCancel() {
    Alert.alert(
      t("Отменить заказ?", "Buyurtmani bekor qilasizmi?"),
      t("Это действие нельзя отменить.", "Bu amalni qaytarib bo'lmaydi."),
      [
        { text: t("Нет", "Yo'q"), style: "cancel" },
        {
          text: t("Да, отменить", "Ha, bekor qilish"),
          style: "destructive",
          onPress: () => cancelMutation.mutate(),
        },
      ]
    );
  }

  function handleDelete() {
    Alert.alert(
      t("Удалить заказ?", "Buyurtmani o'chirasizmi?"),
      t("Заказ будет скрыт из списка. Это действие нельзя отменить.", "Buyurtma ro'yxatdan yashiriladi. Bu amalni qaytarib bo'lmaydi."),
      [
        { text: t("Нет", "Yo'q"), style: "cancel" },
        {
          text: t("Да, удалить", "Ha, o'chirish"),
          style: "destructive",
          onPress: () => deleteMutation.mutate(),
        },
      ]
    );
  }

  /** Скидка в заказе лежит деньгами, а правят её процентом. */
  function discountPercent(): string {
    const whole = Number(order?.subtotal ?? 0);
    const pct = whole > 0 ? (Number(order?.discount ?? 0) / whole) * 100 : 0;
    return pct > 0 ? String(Number(pct.toFixed(2))) : "";
  }

  if (isLoading) return <LoadingState colors={colors} />;

  // Запрос не дошёл — это про связь, а не про заказ: та же проверка, что
  // решает, класть ли действие в очередь. Тогда заказ на месте, и человеку
  // нужна кнопка «Повторить», а не рассказ про удаление и права. А загруженный
  // раньше остаётся на экране: агент читает по нему состав прямо в магазине.
  const noConnection = isError && isRetryableError(error);
  if (!order || (isError && !noConnection)) {
    return (
      <View style={styles.centered}>
        <View style={[styles.errorIcon, { backgroundColor: noConnection ? colors.status.warningDim : colors.status.dangerDim }]}>
          <Feather name={noConnection ? "wifi-off" : "alert-triangle"} size={28} color={noConnection ? colors.status.warning : colors.status.danger} />
        </View>
        <Text style={styles.errorTitle}>{noConnection ? t("Заказ не загрузился", "Buyurtma yuklanmadi") : t("Заказ не найден", "Buyurtma topilmadi")}</Text>
        <Text style={styles.errorSub}>
          {noConnection
            ? t("Нет связи с сервером. Заказ на месте — попробуйте ещё раз.", "Server bilan aloqa yo'q. Buyurtma joyida — yana urinib ko'ring.")
            : t("Возможно, он был удалён или у вас нет доступа.", "Ehtimol, u o'chirilgan yoki sizga ruxsat yo'q.")}
        </Text>
        {noConnection && (
          <TouchableOpacity onPress={() => refetch()} style={[styles.errorBtn, { backgroundColor: colors.brand.primary, borderRadius: Radii.xl }]}>
            <Feather name="refresh-cw" size={16} color={colors.brand.ink} />
            <Text style={styles.errorBtnText}>{t("Повторить", "Qayta urinish")}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={() => router.back()}
          style={[styles.errorBtn, { backgroundColor: noConnection ? colors.bg.elevated : colors.brand.primary, borderRadius: Radii.xl }]}
        >
          <Feather name="arrow-left" size={16} color={noConnection ? colors.text.primary : colors.brand.ink} />
          <Text style={[styles.errorBtnText, noConnection && { color: colors.text.primary }]}>{t("Назад к заказам", "Buyurtmalarga qaytish")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const canCancel = order.status === "new" || (office && order.status === "processing");
  // Удаление и «Детали» (заметки, скидка) на сервере — только офис
  // (order.delete / order.update = operatorQuery); состав — пока заказ не
  // ушёл к курьеру (FIELD_EDITABLE_STATUSES). Кнопки — только там, где
  // действие пройдёт: раньше агент упирался в «Не удалось…» без причины.
  const canEdit = order.status === "new" || order.status === "processing" || order.status === "pending";
  const canDelete = office && (order.status === "new" || order.status === "processing" || order.status === "cancelled");
  const subtotal = Number(order.subtotal ?? order.total ?? 0);
  // Скидка хранится суммой; процент из неё считает карточка итога — и округляет.
  const discount = Number(order.discount ?? 0);

  return (
    <KeyboardSpace style={styles.root}>
      {/* Fixed top bar */}
      <View style={styles.topBar}>
        <PressableScale
          onPress={() => router.back()}
          accessibilityLabel={t("Назад", "Orqaga")}
          haptic="light"
          style={styles.topBarBack}
        >
          <Feather name="arrow-left" size={22} color={colors.text.primary} />
        </PressableScale>
        <View style={{ flex: 1 }}>
          <Text style={styles.topBarTitle}>{t("Заказ", "Buyurtma")} #{order.orderNumber}</Text>
          <Text style={styles.topBarSub}>{fmt(order.createdAt, lang)}</Text>
        </View>
        <PressableScale onPress={handleShare} haptic="light" accessibilityLabel={t("Поделиться", "Ulashish")} style={styles.topBarAction}>
          <Feather name="share-2" size={18} color={colors.brand.primaryLight} />
        </PressableScale>
      </View>

      <Animated.View style={[{ flex: 1 }, fadeInStyle]}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={control}
        >
        {noConnection ? <StaleNote at={dataUpdatedAt} /> : null}
        <PipelineBanner status={order.status} holdReason={order.holdReason} colors={colors} />
        {office && order.status === "pending" ? <HoldDecision order={order} /> : null}
        <DeliveryFailures failures={order.deliveryFailures} />
        <OrderInfoCard order={order} colors={colors} />
        {/*
          Обещанный срок — сразу под сведениями о заказе: агент, открывший
          карточку по звонку «где мой товар», ищет здесь именно его.
        */}
        <Card style={{ marginTop: Spacing.md }}>
          <PromisedDelivery
            value={order.promisedDeliveryAt ?? null}
            onChange={(v) => promiseMutation.mutate(v)}
            status={order.status}
            deliveredAt={order.deliveredAt ?? null}
            editable={acts && canMovePromise(order.status)}
            disabled={promiseMutation.isPending}
          />
        </Card>
        <OrderItemsList order={order} colors={colors} />
        <OrderFinancialSummary order={order} subtotal={subtotal} discount={discount} colors={colors} />
        {acts ? <OrderActions
          canEdit={canEdit}
          canCancel={canCancel}
          canDelete={canDelete}
          cancelPending={cancelMutation.isPending}
          deletePending={deleteMutation.isPending}
          onEdit={() => setShowEditModal(true)}
          onCancel={handleCancel}
          onDelete={handleDelete}
          onRepeat={order.shop?.id ? handleRepeat : undefined}
          repeatPending={repeating}
          colors={colors}
        /> : null}
        {/*
          Переписка — под действиями, а не над ними: сперва то, что с заказом
          делают, потом то, что о нём говорят. Обе ручки открыты агенту и не
          вызывались из приложения ниоткуда — переписка велась в вебе, а
          агент, которого она касается, её не видел.
        */}
        {acts ? <OrderComments orderId={Number(id)} /> : null}
        <View style={{ height: 32 }} />
        </ScrollView>
      </Animated.View>

      <OrderEditModal
        visible={showEditModal}
        canEditDetails={office}
        notes={order.notes ?? ""}
        discount={discountPercent()}
        items={(order.items ?? []).map(item => ({
          id: item.id,
          // Товар нужен, чтобы добавленную строку было чем отправить: сервер
          // различает правку позиции (itemId) и вставку новой (productId).
          productId: item.productId,
          productName: item.productName,
          productCode: item.productCode,
          // С сервера «2.00» строкой; в окне правки сравнивается числом —
          // иначе нетронутая строка считалась изменённой, а поле показывало «2.00».
          quantity: Number(item.quantity),
          unitPrice: Number(item.unitPrice) || 0,
          unit: item.unit,
        }))}
        saving={saveMutation.isPending}
        catalog={catalog}
        catalogFailed={catalogFailed && !catalogLoading}
        onNeedCatalog={() => { setNeedCatalog(true); if (catalogFailed) void loadCatalog(); }}
        onSave={(change) => saveMutation.mutate(change)}
        onClose={() => setShowEditModal(false)}
        colors={colors}
      />
    </KeyboardSpace>
  );
}
