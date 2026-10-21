import { memo, useCallback, useMemo, useRef, useState } from "react";
import { parseAmount } from "../../src/lib/order-money";
import { useRefreshOnFocus } from "../../src/hooks/useRefreshOnFocus";
import { useScrollTopOnFocus } from "../../src/hooks/useScrollTopOnFocus";
import { useRouter } from "expo-router";
import { reportNotQueued, ownerOrThrow, sessionEndedText } from "../../src/lib/offline-guard";
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  RefreshControl, ActivityIndicator, Linking, Alert, Pressable, Share,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { Feather } from "@expo/vector-icons";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors } from "../../src/store/theme";
import { Typography, Spacing, Radii, ThemeColors } from "../../src/theme";
import { Card, Button, Badge, SectionHeader, EmptyState } from "../../src/components/ui";
import { mapUrl, byRoute, isLaterDelivery, type FailChoice } from "../../src/lib/courier-route";
// Отметки — обычным импортом: модуль всё равно подключён ради списка, а
// отложенный import() в тестовой среде не работает, и путь курьера после 401
// нечем было бы проверить.
import { listMyDeliveries, markOutForDelivery, markDelivered, markFailed, rescheduleDelivery, type Delivery } from "../../src/api";
import { useOfflineStore, isRetryableError, deliveryActionOrderId, isOwnedBy, uuidv4 } from "../../src/store/offline";
import { useProofQueue, type ProofEntry } from "../../src/store/proof-queue";
import { FailReasonSheet, type FailSheetMode } from "../../src/components/delivery/FailReasonSheet";
import { HandoverSheet, type HandoverProof } from "../../src/components/delivery/HandoverSheet";
import { dayLabel } from "../../src/lib/business-day";
import { claimGpsOffer } from "../../src/lib/gps-nudge";
import { markPlace } from "../../src/lib/mark-place";
import { trackingLinkOrNull, trackingShareText } from "../../src/lib/share-order";
import { useAuthStore } from "../../src/store/auth";
import { errorText } from "../../src/lib/error-text";
import { notify } from "../../src/store/toast";
import * as Haptics from "expo-haptics";
import * as Network from "expo-network";
import { formatMoney } from "../../src/store/branding";
import { getCourierKpi } from "../../src/api";
import { deliveryStatusLabel } from "../../src/lib/order-status";
import { plural } from "../../src/lib/plural";
import { tt, useT, useLang } from "../../src/i18n";

/* Слово — из общего словаря, здесь только значок и вид плашки. */
const STATUS_CONFIG: Record<string, { icon: keyof typeof Feather.glyphMap; variant: "info" | "warning" | "success" | "danger" }> = {
  not_assigned:     { icon: "clock",        variant: "warning" },
  assigned:         { icon: "package",      variant: "info" },
  out_for_delivery: { icon: "truck",        variant: "warning" },
  delivered:        { icon: "check-circle", variant: "success" },
  failed:           { icon: "x-circle",     variant: "danger" },
};

/**
 * Итоги месяца у курьера.
 *
 * ── Почему отдельно от строки «Ожидают · В пути» ────────────────────────────
 *
 * Строка под заголовком считает СЕГОДНЯШНИЙ маршрут: сколько ждёт, сколько
 * в пути. Это вопрос «что я ещё не сделал». А «сколько я отвёз за месяц» —
 * вопрос про работу целиком, и по сегодняшнему дню на него не ответить.
 *
 * ── Почему внизу списка ─────────────────────────────────────────────────────
 *
 * Блок стоял над маршрутом вместе с двумя кольцами: первая точка уезжала за
 * край экрана, и курьер каждое утро листал мимо итогов месяца, чтобы увидеть,
 * куда ехать. Итоги нужны раз в день, точка — каждые двадцать минут.
 *
 * ── Почему рядом с зарплатой ────────────────────────────────────────────────
 *
 * Довезённое и рабочие дни — ровно те числа, из которых складывается его
 * выплата (ставка × довезённое, суточные × дни). Видеть их порознь значит
 * заставлять человека сверять два экрана, чтобы проверить свои деньги.
 */
function MonthTotals() {
  const colors = useThemeColors();
  const t = useT();
  const router = useRouter();

  /*
    Отказ гасится в null: блока просто не будет. Экран доставок — рабочий, и
    ронять его из-за показателей нельзя.
  */
  const { data } = useQuery({
    queryKey: ["courierKpi", "month"],
    queryFn: () => getCourierKpi("month").catch(() => null),
    retry: false,
  });

  if (!data) return null;

  const cells = [
    { label: t("Довезено", "Yetkazildi"), value: String(data.delivered) },
    { label: t("Сорвано", "Bajarilmadi"), value: String(data.failed) },
    // Ноль назначенных — это не «ноль процентов успеха», а «мерить нечего».
    { label: t("Успешных", "Muvaffaqiyatli"), value: data.delivered + data.failed > 0 ? `${data.successRate}%` : "—" },
    { label: t("Рабочих дней", "Ish kunlari"), value: String(data.workDays) },
  ];

  return (
    <Card style={{ marginTop: 4, marginBottom: 12 }} onPress={() => router.push("/salary")}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: Spacing.md }}>
        <Text style={{
          fontFamily: Typography.fontMedium, fontSize: Typography.size.xs,
          letterSpacing: 1.5, textTransform: "uppercase", color: colors.text.muted,
        }}>
          {t("Итоги месяца", "Oy yakuni")}
        </Text>
        <Feather name="chevron-right" size={16} color={colors.text.tertiary} />
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: Spacing.md }}>
        {cells.map((c) => (
          <View key={c.label} style={{ width: "50%" }}>
            <Text style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.lg, color: colors.text.primary }}>
              {c.value}
            </Text>
            <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.text.tertiary, marginTop: 2 }}>
              {c.label}
            </Text>
          </View>
        ))}
      </View>

      <View style={{ marginTop: Spacing.md, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: colors.border.subtle, flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.secondary }}>
          {t("Привезено денег", "Pul olib kelindi")}
        </Text>
        <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.sm, color: colors.text.primary }}>
          {formatMoney(data.cashCollected)}
        </Text>
      </View>
    </Card>
  );
}

type DeliveryRow =
  | { type: "header"; key: string; title: string }
  /** Кнопка «Выехал по всем» — над разделом ожидающих, когда точек больше одной. */
  | { type: "take-all"; key: string; count: number }
  | { type: "transit"; key: string; order: Delivery }
  | { type: "assigned"; key: string; order: Delivery }
  | { type: "queued"; key: string; order: Delivery }
  /** Подтверждение вручения, которое ещё не ушло (store/proof-queue). */
  | { type: "proof"; key: string; entry: ProofEntry }
  /** Заголовок свёрнутого раздела «Перенесено» — нажатием раскрывается. */
  | { type: "later-header"; key: string; count: number; open: boolean }
  | { type: "later"; key: string; order: Delivery };

/** Как называется отложенная отметка, пока она ждёт связи. */
function queuedLabel(t: (ru: string, uz: string) => string, type: string | undefined): string {
  switch (type) {
    case "markOutForDelivery": return t("Выехал", "Yo'lga chiqdi");
    case "markDelivered":
    case "completeDelivery": return t("Доставлено", "Yetkazildi");
    case "markFailed": return t("Не доставлено", "Yetkazilmadi");
    case "reschedule": return t("Перенос", "Ko'chirish");
    default: return t("Отмечено", "Belgilandi");
  }
}

/*
  Текст красной подсказки — человеку, а не строке axios.

  Сюда доходит только то, что не удалось сложить в очередь: обрыв связи
  перехватывается в самой мутации. Но перехват может и не успеть — не сработала
  запись в очередь, отказала проверка сети, — и тогда курьер на улице получал
  красным «Network Error»: ни что делать, ни сохранилось ли действие. Пустое
  сообщение сервера всплывало пустой красной полосой: тост ничего не фильтрует.
*/
function failureText(e: unknown): string {
  if (isRetryableError(e)) return tt("Нет связи. Действие не сохранилось — повторите, когда появится сеть.", "Aloqa yo'q. Amal saqlanmadi — tarmoq paydo bo'lganda qaytaring.");
  // Дальше говорит errorText: он пропускает слова сервера («Заказ уже
  // завершён») и переводит на русский всё остальное. Здесь стояло сырое
  // e.message — вместе с ним наружу лезли «Request failed with status code 400»
  // и пустая красная полоса, когда сообщения не было вовсе.
  return errorText(e);
}

export default function DeliveriesScreen() {
  // Вкладку не размонтируют при переключении, поэтому запрос уходит один раз
  // за запуск. Здесь данные этого экрана помечаются устаревшими при возврате
  // на него — подробности в самом хуке.
  useRefreshOnFocus([["myDeliveries"]]);
  const router = useRouter();
  const listRef = useRef<FlatList>(null);
  useScrollTopOnFocus(listRef);
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const t = useT();
  const lang = useLang();
  const qc = useQueryClient();
  const [cashInputs, setCashInputs] = useState<Record<number, string>>({});
  /*
    Причина «не доставлено» спрашивается своим окном, а не Alert: на Android
    в Alert помещаются три кнопки, а нужны три причины, «Другое» и «Отмена».
  */
  const [failFor, setFailFor] = useState<{ order: Delivery; mode: FailSheetMode } | null>(null);
  /*
    После «Доставлено» — окно подтверждения вручения (фото, подпись, кто
    принял). Необязательное: «Пропустить» закрывает его, доставка уже стоит.
  */
  const [proofFor, setProofFor] = useState<Delivery | null>(null);
  /*
    «Перенесено» свёрнуто: эти заказы сегодня не везут, и раскрытыми они
    отодвигали бы маршрут дня. Раскрывается нажатием на заголовок.
  */
  const [laterOpen, setLaterOpen] = useState(false);
  /*
    «Выехал по всем» гонит ту же мутацию по точкам подряд. Пока он идёт, тост
    и обновление списка на каждую точку не нужны: тридцать «Взято в
    доставку!» и тридцать перезапросов маршрута на EDGE — это минута
    мигания. Один итог в конце.
  */
  const bulkOut = useRef(false);

  // С перенесёнными на другие дни: они идут в свёрнутый раздел «Перенесено»,
  // а не пропадают с телефона до своего дня.
  const { data: deliveries, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["myDeliveries"],
    queryFn: () => listMyDeliveries(true),
  });

  const { addDeliveryAction, deliveryActions: allActions, retryDeliveryAction, discardDeliveryAction } = useOfflineStore();
  /*
    Только свои отметки. Карточки ключуются номером заказа, а заказ могли
    переназначить с курьера А на Б: отметка А ложилась на карточку Б — либо
    «ждут отправки» без кнопок, либо «отклонено» с «Убрать», стиравшим
    работу А. Правило то же, что у очереди (isOwnedBy).
  */
  const userId = useAuthStore(s => s.user?.id);
  const isCourier = useAuthStore(s => s.user?.role) === "courier";
  const deliveryActions = useMemo(() => allActions.filter(a => isOwnedBy(a, userId)), [allActions, userId]);
  const { entries: allProofs, add: addProof, sync: syncProofs, retry: retryProof, remove: removeProof } = useProofQueue();
  // Свои и ещё не ушедшие — по тому же правилу, что отметки.
  const proofs = useMemo(() => allProofs.filter(p => !p.synced && isOwnedBy(p, userId)), [allProofs, userId]);

  // An order queued offline stays in `myDeliveries` untouched — there's no
  // server response to update it with yet — so without this, the card kept
  // showing active buttons and a courier could queue a second markDelivered
  // (or markFailed) for the same order before the first ever syncs. The
  // backend now rejects a duplicate on sync, but it still shows up in the
  // queue as a confusing "failed" entry instead of never being created.
  //
  // Считается в useMemo, а не в теле отрисовки: суммы наличных лежат в
  // состоянии экрана, и без этого каждая набранная цифра пересобирала Set по
  // всей очереди и трижды перебирала маршрут из 30–60 точек. Цифры появлялись
  // в поле с задержкой.
  const queuedActionByOrder = useMemo(() => {
    const byOrder = new Map<number, string>();
    for (const a of deliveryActions) {
      if (!a.synced) byOrder.set(deliveryActionOrderId(a.action), a.action.type);
    }
    return byOrder;
  }, [deliveryActions]);
  /*
    Отметка, которую сервер ОТВЕРГ по существу («заказ уже завершён», «не
    назначен на вас»), — не «ждёт связи». Она висела в «ЖДУТ ОТПРАВКИ» до
    конца дня без текста ошибки и без кнопок: ни повторить, ни убрать —
    кнопки были только на вкладке «Заказы», которой у курьера нет.
  */
  const failedActionByOrder = useMemo(() => {
    const byOrder = new Map<number, { id: string; error: string; retryable: boolean }>();
    for (const a of deliveryActions) {
      if (!a.synced && a.status === "failed") {
        byOrder.set(deliveryActionOrderId(a.action), { id: a.id, error: a.error ?? t("Сервер отклонил отметку", "Server belgini rad etdi"), retryable: a.retryable !== false });
      }
    }
    return byOrder;
  }, [deliveryActions, t]);

  /*
    Отложенный «выехал» — не конец работы с заказом, а её середина.

    Раньше любая отложенная отметка убирала заказ в «ЖДУТ ОТПРАВКИ» без
    кнопок, и курьер без связи мог сделать по заказу только одно действие:
    «выехал» — и всё, «доставлен» ждал появления сети. Очередь теперь уходит
    по одной и по порядку, поэтому заказ с отложенным «выехал» показывается
    «В ПУТИ» со всеми кнопками, а «ждут отправки» — только отметки, после
    которых делать уже нечего (доставлен, недоставлен, проведён).
  */
  const queuedOrderIds = useMemo(
    () => new Set([...queuedActionByOrder].filter(([, type]) => type !== "markOutForDelivery").map(([id]) => id)),
    [queuedActionByOrder],
  );
  const locallyOut = useMemo(
    () => new Set([...queuedActionByOrder].filter(([, type]) => type === "markOutForDelivery").map(([id]) => id)),
    [queuedActionByOrder],
  );

  /*
    Подтверждение вручения — в свою очередь, а не запросом отсюда: снимок
    грузится долго, а «Доставлено» по этому заказу может ещё ждать связи.
    Очередь отправит его, когда отметка уйдёт (store/proof-queue).
  */
  const askProof = useCallback((order: Delivery) => {
    if (isCourier) setProofFor(order);
  }, [isCourier]);
  const saveProof = useCallback(async (order: Delivery, proof: HandoverProof) => {
    setProofFor(null);
    const ok = await addProof({ orderId: order.id, orderNumber: order.orderNumber, shopName: order.shopName, ...proof, ownerId: userId });
    if (!ok) { reportNotQueued(t("Подтверждение", "Tasdiq")); return; }
    notify.success(t("Подтверждение сохранено — уйдёт само", "Tasdiq saqlandi — o'zi yuboriladi"));
    void syncProofs();
  }, [addProof, syncProofs, userId, t]);

  /*
    Первый выезд за день без включённого слежения — на вкладку GPS, к окну
    согласия (lib/gps-nudge). Сам экран доставок слежение не включает: см. там.
  */
  const offerTracking = useCallback(() => {
    if (!isCourier || userId == null) return;
    void claimGpsOffer(userId).then(offer => {
      if (offer) router.push({ pathname: "/(tabs)/gps", params: { ask: "1" } });
    });
  }, [isCourier, userId, router]);

  /*
    В мутацию уходит весь заказ, а не один его id.

    Очередь неотправленных писала «Выезд #417» — это номер строки в базе,
    которого нет ни в накладной, ни в разговоре с оператором. Номер заказа и
    магазин известны ровно здесь, в момент нажатия кнопки; дальше, когда связь
    появится, доставать их будет неоткуда.
  */
  const markOut = useMutation({
    mutationFn: async (order: Delivery) => {
      const orderId = order.id;
      const queuedMeta = {
        orderNumber: order.orderNumber,
        shopName: order.shopName,
        createdAt: new Date().toISOString(),
        synced: false,
        // Курьер — до запроса: при 401 отметка ложится в очередь уже после
        // того, как перехватчик обнулил вошедшего (см. addDeliveryAction).
        // Вошедшего нет уже сейчас — запрос не уходит, в очередь ничего не
        // ложится, onError скажет «Сессия закончилась» (lib/offline-guard).
        ownerId: ownerOrThrow(),
      };
      const net = await Network.getNetworkStateAsync();
      if (!net.isConnected) {
        const queued = await addDeliveryAction({
          id: `markOut-${orderId}-${Date.now()}`,
          action: { type: "markOutForDelivery", orderId },
          ...queuedMeta,
        });
        return { offline: true, queued };
      }
      try {
        // return await, а не return: без await обещание уходит из try наружу,
        // и написанный ниже перехват не срабатывал ни разу — ошибка сети
        // улетала в onError, а действие не попадало в очередь.
        return await markOutForDelivery(orderId);
      } catch (e) {
        // Предполётная проверка сказала «сеть есть», но запрос всё равно
        // не дошёл. В дверях магазина это обычное дело, а не исключение:
        // Android считает подключением и EDGE, и Wi-Fi с окном входа.
        //
        // Раньше здесь перехвата не было вовсе. Курьер жал «Доставлено»,
        // вводил принятую сумму, получал тост с текстом ошибки — и
        // действие не сохранялось нигде: ни на сервере, ни в очереди.
        // Товар отдан, деньги в кармане, в системе ничего.
        if (!isRetryableError(e)) throw e;
        const queued = await addDeliveryAction({
          id: `markOut-${orderId}-${Date.now()}`,
          action: { type: "markOutForDelivery", orderId },
          ...queuedMeta,
        });
        return { offline: true, queued };
      }
    },
    onSuccess: (result: { offline?: boolean; queued?: boolean } | void) => {
      if (result?.offline) {
        // Очередь могла не записаться на диск — тогда отметка исчезнет вместе
        // с приложением, и говорить «сохранено» нельзя.
        if (!result.queued) { reportNotQueued(t("Отметка", "Belgi")); return; }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        notify.info(t("Нет подключения. Действие сохранено офлайн.", "Aloqa yo'q. Amal oflayn saqlandi."));
        // Выехал без связи — тем более нужен след: точки копятся и уйдут сами.
        if (!bulkOut.current) offerTracking();
        return;
      }
      if (bulkOut.current) return;
      qc.invalidateQueries({ queryKey: ["myDeliveries"] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      notify.success(t("Взято в доставку!", "Yetkazishga olindi!"));
      offerTracking();
    },
    onError: (e: Error) => notify.error(failureText(e)),
  });

  const markDel = useMutation({
    mutationFn: async ({ order, cashAmount }: { order: Delivery; cashAmount?: string }) => {
      const orderId = order.id;
      const ownerId = ownerOrThrow();
      // Где нажато «Доставлено» — сейчас, а не когда очередь дозвонится.
      const place = await markPlace();
      const queuedMeta = {
        orderNumber: order.orderNumber,
        shopName: order.shopName,
        createdAt: new Date().toISOString(),
        synced: false,
        // Курьер — до запроса: при 401 отметка ложится в очередь уже после
        // того, как перехватчик обнулил вошедшего (см. addDeliveryAction).
        // Вошедшего нет уже сейчас — запрос не уходит, в очередь ничего не
        // ложится, onError скажет «Сессия закончилась» (lib/offline-guard).
        ownerId,
      };
      const net = await Network.getNetworkStateAsync();
      if (!net.isConnected) {
        const queued = await addDeliveryAction({
          id: `markDel-${orderId}-${Date.now()}`,
          action: { type: "markDelivered", orderId, cashAmount, ...place },
          ...queuedMeta,
        });
        return { offline: true, queued };
      }
      try {
        // return await, а не return: без await обещание уходит из try наружу,
        // и написанный ниже перехват не срабатывал ни разу — ошибка сети
        // улетала в onError, а действие не попадало в очередь. Именно то, от
        // чего этот перехват и писали: товар отдан, деньги в кармане, в
        // системе ничего.
        return await markDelivered(orderId, cashAmount, undefined, place);
      } catch (e) {
        // Предполётная проверка сказала «сеть есть», но запрос всё равно
        // не дошёл. В дверях магазина это обычное дело, а не исключение:
        // Android считает подключением и EDGE, и Wi-Fi с окном входа.
        //
        // Раньше здесь перехвата не было вовсе. Курьер жал «Доставлено»,
        // вводил принятую сумму, получал тост с текстом ошибки — и
        // действие не сохранялось нигде: ни на сервере, ни в очереди.
        // Товар отдан, деньги в кармане, в системе ничего.
        if (!isRetryableError(e)) throw e;
        const queued = await addDeliveryAction({
          id: `markDel-${orderId}-${Date.now()}`,
          action: { type: "markDelivered", orderId, cashAmount, ...place },
          ...queuedMeta,
        });
        return { offline: true, queued };
      }
    },
    onSuccess: (result: { offline?: boolean; queued?: boolean } | void, { order }) => {
      if (result?.offline) {
        // Очередь могла не записаться на диск — тогда отметка исчезнет вместе
        // с приложением, и говорить «сохранено» нельзя.
        if (!result.queued) { reportNotQueued(t("Отметка", "Belgi")); return; }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        notify.info(t("Нет подключения. Действие сохранено офлайн.", "Aloqa yo'q. Amal oflayn saqlandi."));
        // Подтверждение ляжет в свою очередь и уйдёт после «Доставлено».
        askProof(order);
        return;
      }
      qc.invalidateQueries({ queryKey: ["myDeliveries"] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      notify.success(t("Доставлено!", "Yetkazildi!"));
      askProof(order);
    },
    onError: (e: Error) => notify.error(failureText(e)),
  });

  /*
    «Не доставлено» и «Перенести» — одна мутация: окно одно, и с выбранным
    днём та же отметка становится переносом (заказ остаётся за курьером).

    Ключ отметки снимается ДО запроса и уходит с ним: ответ пропал на слабой
    связи — запись ложится в очередь с тем же ключом (он же её id), и сервер
    узнаёт повтор, а не пишет курьеру вторую попытку.
  */
  const markFail = useMutation({
    mutationFn: async ({ order, choice }: { order: Delivery; choice: FailChoice }) => {
      const orderId = order.id;
      const key = uuidv4();
      const { reasonCode, note, date } = choice;
      const ownerId = ownerOrThrow();
      // Где нажата отметка — на доску развоза (lib/mark-place).
      const place = await markPlace();
      const action = date
        ? { type: "reschedule" as const, orderId, date, reasonCode, note, ...place }
        : { type: "markFailed" as const, orderId, reasonCode, note, ...place };
      const queuedMeta = {
        orderNumber: order.orderNumber,
        shopName: order.shopName,
        createdAt: new Date().toISOString(),
        synced: false,
        // Курьер — до запроса: при 401 отметка ложится в очередь уже после
        // того, как перехватчик обнулил вошедшего (см. addDeliveryAction).
        // Вошедшего нет уже сейчас — запрос не уходит, в очередь ничего не
        // ложится, onError скажет «Сессия закончилась» (lib/offline-guard).
        ownerId,
      };
      const net = await Network.getNetworkStateAsync();
      if (!net.isConnected) {
        const queued = await addDeliveryAction({ id: key, action, ...queuedMeta });
        return { offline: true, queued };
      }
      try {
        // return await, а не return: без await обещание уходит из try наружу,
        // и написанный ниже перехват не срабатывал ни разу — ошибка сети
        // улетала в onError, а действие не попадало в очередь.
        const detail = { reasonCode, note, idempotencyKey: key, ...place };
        return await (date ? rescheduleDelivery(orderId, date, detail) : markFailed(orderId, undefined, detail));
      } catch (e) {
        // Предполётная проверка сказала «сеть есть», но запрос всё равно
        // не дошёл. В дверях магазина это обычное дело, а не исключение:
        // Android считает подключением и EDGE, и Wi-Fi с окном входа.
        //
        // Раньше здесь перехвата не было вовсе. Курьер жал «Доставлено»,
        // вводил принятую сумму, получал тост с текстом ошибки — и
        // действие не сохранялось нигде: ни на сервере, ни в очереди.
        // Товар отдан, деньги в кармане, в системе ничего.
        if (!isRetryableError(e)) throw e;
        const queued = await addDeliveryAction({ id: key, action, ...queuedMeta });
        return { offline: true, queued };
      }
    },
    onSuccess: (result: { offline?: boolean; queued?: boolean } | void, { choice }) => {
      if (result?.offline) {
        // Очередь могла не записаться на диск — тогда отметка исчезнет вместе
        // с приложением, и говорить «сохранено» нельзя.
        if (!result.queued) { reportNotQueued(t("Отметка", "Belgi")); return; }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        notify.info(t("Нет подключения. Действие сохранено офлайн.", "Aloqa yo'q. Amal oflayn saqlandi."));
        return;
      }
      qc.invalidateQueries({ queryKey: ["myDeliveries"] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      if (choice.date) {
        const day = dayLabel(choice.date, new Date(), lang);
        notify.success(t(`Перенесено: ${day}`, `Ko'chirildi: ${day}`));
      } else {
        notify.warning(t("Отмечено как недоставлено", "Yetkazilmadi deb belgilandi"));
      }
    },
    onError: (e: Error) => notify.error(failureText(e)),
  });

  const { queued, assigned, inTransit, totalDeliveries, later } = useMemo(() => {
    /*
      Маршрут дня — по месту, которое задал диспетчер (routeSeq), а не по
      времени создания заказа: курьер едет по порядку сверху вниз. Заказы,
      перенесённые на другой день, в маршрут не идут — у них свой раздел.
      Ждущий отправки перенос остаётся в «ЖДУТ ОТПРАВКИ»: сервер о нём ещё
      не знает, а курьер должен видеть, что отметка не потерялась.
    */
    const route = byRoute(deliveries ?? []);
    const all = route.filter(d => !isLaterDelivery(d) || queuedOrderIds.has(d.id));
    return {
      later: route.filter(d => isLaterDelivery(d) && !queuedOrderIds.has(d.id)),
      queued: all.filter((d: Delivery) => queuedOrderIds.has(d.id)),
      assigned: all.filter((d: Delivery) => d.deliveryStatus === "assigned" && !queuedOrderIds.has(d.id) && !locallyOut.has(d.id)),
      inTransit: all.filter((d: Delivery) => (d.deliveryStatus === "out_for_delivery" || locallyOut.has(d.id)) && !queuedOrderIds.has(d.id)),
      totalDeliveries: all.length,
    };
  }, [deliveries, queuedOrderIds, locallyOut]);

  /*
    Маршрут — один плоский список «заголовок + карточка», как на вкладке
    заказов. Раньше он строился двумя .map внутри ScrollView: все 30–60
    карточек монтировались разом, вместе с полями ввода и кнопками, хотя видно
    из них три. Экран открывался медленно и дёргался при прокрутке.
  */
  const items = useMemo(() => {
    const rows: DeliveryRow[] = [];
    /*
      Отложенные идут первыми: это единственное, что человек только что сделал
      руками, и он должен видеть, что отметка не потерялась.
    */
    if (queued.length > 0) {
      rows.push({ type: "header", key: "h-queued", title: t("ЖДУТ ОТПРАВКИ", "YUBORISHNI KUTMOQDA") });
      for (const order of queued) rows.push({ type: "queued", key: `q-${order.id}`, order });
    }
    if (inTransit.length > 0) {
      rows.push({ type: "header", key: "h-transit", title: t("В ПУТИ", "YO'LDA") });
      for (const order of inTransit) rows.push({ type: "transit", key: `t-${order.id}`, order });
    }
    if (assigned.length > 0) {
      // Одна точка — хватает кнопки на карточке; «по всем» имеет смысл от двух.
      if (assigned.length > 1) rows.push({ type: "take-all", key: "take-all", count: assigned.length });
      rows.push({ type: "header", key: "h-assigned", title: t("ОЖИДАЮТ ДОСТАВКИ", "YETKAZISHNI KUTMOQDA") });
      for (const order of assigned) rows.push({ type: "assigned", key: `a-${order.id}`, order });
    }
    /*
      Подтверждения вручения, которые ещё не ушли: ждут связи, ждут отметки
      «Доставлено» или отвергнуты. Заказа в маршруте уже нет (доставлен), и
      без этих строк курьер не узнал бы, что фото с подписью не дошли.
    */
    if (proofs.length > 0) {
      rows.push({ type: "header", key: "h-proofs", title: t("ПОДТВЕРЖДЕНИЯ ВРУЧЕНИЯ", "TOPSHIRISH TASDIQLARI") });
      for (const entry of proofs) rows.push({ type: "proof", key: `p-${entry.id}`, entry });
    }
    if (later.length > 0) {
      rows.push({ type: "later-header", key: "h-later", count: later.length, open: laterOpen });
      if (laterOpen) for (const order of later) rows.push({ type: "later", key: `l-${order.id}`, order });
    }
    return rows;
  }, [queued, inTransit, assigned, proofs, later, laterOpen, t]);

  const handleOpenFull = useCallback((order: Delivery) => {
    router.push({ pathname: "/order/deliver", params: { id: String(order.id) } });
  }, [router]);

  /*
    Карта — по координатам точки, а не по тексту адреса; текст остаётся
    запасным путём. Разбор адреса и координат — в lib/courier-route.
  */
  const openMap = useCallback(async (order: Delivery) => {
    const url = mapUrl(order);
    if (!url) { notify.error(t("У магазина нет ни адреса, ни координат", "Do'konning na manzili, na koordinatalari bor")); return; }
    try {
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        await Linking.openURL(url);
      } else {
        notify.error(t("Не удалось открыть карты", "Xaritani ochib bo'lmadi"));
      }
    } catch {
      notify.error(t("Не удалось открыть карты", "Xaritani ochib bo'lmadi"));
    }
  }, [t]);

  /*
    Обработчики карточек держатся неизменными между отрисовками, иначе
    React.memo на карточке бессмысленна: новая функция — новый пропс — и
    перерисовывается весь маршрут на каждую цифру в поле наличных. Сумму
    карточка передаёт из своего пропса, поэтому cashInputs сюда не входит.
  */
  const mutateDeliver = markDel.mutate;
  const mutateFail = markFail.mutate;
  const mutateOut = markOut.mutate;

  const handleCashChange = useCallback((orderId: number, value: string) => {
    setCashInputs(prev => ({ ...prev, [orderId]: value }));
  }, []);

  const handleDeliver = useCallback((order: Delivery, cashAmount: string) => {
    /*
      Сумма разбирается ЗДЕСЬ, а не уходит строкой как набрали.

      Поле принимало «150,50» — русская раскладка даёт запятую, — и эта
      строка уходила на сервер как есть. Там она превращалась в ноль: заказ
      отмечался доставленным, деньги курьер взял, а в системе оплаты нет, и
      магазину оставался долг на всю сумму.

      Ровно эта беда уже была разобрана на экране сдачи доставки; здесь
      живой путь курьера, и он оставался прежним.
    */
    const paid = parseAmount(cashAmount);
    const who = `${order.orderNumber} → ${order.shopName}`;
    const cash = paid > 0 ? t(`\nНаличными: ${formatMoney(paid)}`, `\nNaqd: ${formatMoney(paid)}`) : "";
    Alert.alert(t("Доставлено?", "Yetkazildimi?"), t(`Заказ ${who}${cash}`, `Buyurtma ${who}${cash}`), [
      { text: t("Отмена", "Bekor"), style: "cancel" },
      { text: t("Да", "Ha"), onPress: () => mutateDeliver({ order, cashAmount: paid > 0 ? String(paid) : undefined }) },
    ]);
  }, [mutateDeliver, t]);

  /*
    Было: Alert «Не доставлено? — Да», и отметка уходила без причины.
    Оператор видел «не доставлено» и звонил курьеру спросить, что случилось.
    Теперь — окно с причинами; без причины отметка не ставится.
  */
  const handleFail = useCallback((order: Delivery) => setFailFor({ order, mode: "fail" }), []);
  /*
    «Перенести» до выезда: магазин звонит утром «привезите в пятницу» — курьер
    переносит, не выезжая. Было только из «в пути», через «Не доставлено».
  */
  const handleReschedule = useCallback((order: Delivery) => setFailFor({ order, mode: "reschedule" }), []);

  /*
    «Магазину» — ссылка «где мой заказ» (страница /t/ веба): магазин сам
    видит, что заказ в пути, и не звонит курьеру за рулём. Без ссылки
    отправлять нечего — тогда честно говорим, что не вышло.
  */
  const shareTracking = useCallback(async (order: Delivery) => {
    const url = await trackingLinkOrNull(order.id);
    if (!url) {
      notify.error(t("Ссылку получить не удалось — проверьте связь", "Havolani olib bo'lmadi — aloqani tekshiring"));
      return;
    }
    try {
      await Share.share({ message: `${trackingShareText(order.orderNumber)}\n${url}` });
    } catch {
      // Окно закрыли — сообщать нечего.
    }
  }, [t]);
  const confirmFail = useCallback((order: Delivery, choice: FailChoice) => {
    setFailFor(null);
    mutateFail({ order, choice });
  }, [mutateFail]);

  const handleTakeOut = useCallback((order: Delivery) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    mutateOut(order);
  }, [mutateOut]);

  const mutateOutAsync = markOut.mutateAsync;
  /*
    «Выехал по всем»: та же мутация, по точкам подряд в порядке списка.

    Было: курьер с 30 точками утром на складе нажимал «Взять в доставку»
    30 раз. Подряд, а не разом: очередь без сети ложится по одной в том же
    порядке, а на сети в полёте один запрос, и гаснет ровно та карточка, по
    которой идёт отметка. Отказ по одной точке не останавливает остальные —
    его текст показывает onError, а итог говорит, сколько не вышло.
  */
  const handleTakeAllOut = useCallback((orders: Delivery[]) => {
    const n = orders.length;
    Alert.alert(t("Выехал по всем?", "Hammasiga yo'lga chiqdingizmi?"), t(`${n} ${plural(n, "точка", "точки", "точек")} перейдут «в путь».`, `${n} ta nuqta «yo'lda»ga o'tadi.`), [
      { text: t("Отмена", "Bekor"), style: "cancel" },
      { text: t("Выехал", "Yo'lga chiqdim"), onPress: async () => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        bulkOut.current = true;
        let failed = 0;
        let ended = false;
        try {
          for (const order of orders) {
            // Ответ 401 на одной из точек обнулил вошедшего: остальные не
            // отмечаем вовсе. Раньше цикл шёл дальше, и каждая следующая
            // точка давала своё окно «нет места» — до двадцати девяти подряд.
            if (!useAuthStore.getState().user) { ended = true; break; }
            try { await mutateOutAsync(order); } catch { failed += 1; }
          }
        } finally {
          bulkOut.current = false;
        }
        qc.invalidateQueries({ queryKey: ["myDeliveries"] });
        // Одно честное сообщение вместо итога: отмеченное до 401 лежит в очереди под курьером.
        if (ended) { notify.error(sessionEndedText()); return; }
        if (failed < orders.length) offerTracking();
        const done = orders.length - failed;
        if (failed === 0) notify.success(t(`Выехал по ${done} ${plural(done, "точке", "точкам", "точкам")}`, `${done} ta nuqta bo'yicha yo'lga chiqdingiz`));
        else notify.warning(t(`Выехал по ${done} из ${n}, не вышло: ${failed}`, `${n} tadan ${done} tasi yo'lda, chiqmadi: ${failed}`));
      } },
    ]);
  }, [mutateOutAsync, qc, t, offerTracking]);

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg.primary, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" color={colors.accent.primary} />
      </View>
    );
  }

  // Не удалось загрузить — это НЕ то же самое, что «доставок нет».
  //
  // Раньше ветки ошибки не было вовсе: при неудачном запросе список выходил
  // пустым, и экран честно рисовал «Ожидают 0 / В пути 0». Курьер, открывший
  // приложение на складе в подвале, делал единственный разумный вывод — что
  // маршрут на сегодня не назначили — и уезжал. Баннер «нет сети» тут не
  // помогает: он показывается только при полном обрыве, а при слабом сигнале
  // запрос просто не доходит.
  if (isError) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg.primary, paddingTop: insets.top, justifyContent: "center", padding: Spacing.base }}>
        <EmptyState
          icon="alert-circle"
          title={t("Не удалось загрузить доставки", "Yetkazishlarni yuklab bo'lmadi")}
          description={t("Это сбой связи, а не пустой маршрут. Проверьте подключение и попробуйте снова.", "Bu aloqa uzilishi, marshrut bo'sh degani emas. Ulanishni tekshirib, qayta urinib ko'ring.")}
        />
        <Button onPress={() => { void refetch(); }} loading={isFetching} style={{ marginTop: Spacing.base }}>
          {t("Повторить", "Qayta urinish")}
        </Button>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary, paddingTop: insets.top }}>
      <View
        style={{
          paddingHorizontal: Spacing.base,
          paddingBottom: Spacing.md,
          paddingTop: Spacing.sm,
        }}
      >
        <Text
          style={{
            fontFamily: Typography.fontExtraBold,
            fontSize: Typography.size.xxl,
            color: colors.text.primary,
          }}
        >
          {t("Доставки", "Yetkazishlar")}
        </Text>
        {/*
          Вместо двух колец «Ожидают / В пути» — одна строка. Кольца с
          процентами от общего числа занимали треть экрана, и первая точка
          маршрута уезжала за край: курьер листал их каждое утро.
        */}
        <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.muted, marginTop: 2 }}>
          {t(`Ожидают ${assigned.length} · В пути ${inTransit.length}`, `Kutmoqda ${assigned.length} · Yo'lda ${inTransit.length}`)}
        </Text>
      </View>

      <FlatList
        ref={listRef}
        data={items}
        keyExtractor={row => row.key}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: Spacing.base,
          paddingBottom: insets.bottom + 100,
        }}
        /*
          Первое касание после ввода суммы съедала клавиатура: по умолчанию оно
          только убирает её и до кнопки не доходит. А кнопки «Доставлено» и «Не
          доставлено» стоят прямо под полем «Сумма наличных» — курьер вбивал
          сумму, жал «Доставлено», ничего не происходило, он жал ещё раз.
        */
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isFetching}
            onRefresh={refetch}
            tintColor={colors.accent.primary}
          />
        }
        /*
          Итоги месяца — ПОД маршрутом, а не над ним.

          Строка под заголовком отвечает «что осталось СЕГОДНЯ», и это разные
          вопросы: курьер не видел, сколько он отвёз за месяц, сколько довёз
          денег и в скольких днях выходил. Ручка (kpi.courierKpi) была
          написана и не вызывалась ниоткуда — свои показатели он не видел
          вовсе. А наверху блок закрывал первую точку маршрута.
        */
        ListFooterComponent={<MonthTotals />}
        ListEmptyComponent={
          <EmptyState
            icon="truck"
            title={totalDeliveries === 0 ? t("Нет заказов на доставку", "Yetkaziladigan buyurtma yo'q") : t("Маршрут пройден", "Marshrut yakunlandi")}
          />
        }
        renderItem={({ item }) => {
          if (item.type === "header") return <SectionHeader title={item.title} />;
          if (item.type === "take-all") {
            return (
              <Button variant="primary" icon="truck" onPress={() => handleTakeAllOut(assigned)} loading={markOut.isPending && bulkOut.current} style={{ marginBottom: 12 }}>
                {t(`Выехал по всем (${item.count})`, `Hammasiga yo'lga chiqdim (${item.count})`)}
              </Button>
            );
          }
          if (item.type === "queued") {
            /*
              Отметка уже стоит, но ещё не ушла. Карточка приглушена и без
              кнопок: нажимать нечего, а исчезать ей нельзя — иначе курьер не
              знает, приняли его отметку или потеряли.
            */
            return (
              <Card style={{ marginBottom: 12, padding: 16, opacity: 0.75 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary }}>
                      {item.order.orderNumber}
                    </Text>
                    <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.muted, marginTop: 2 }}>
                      {item.order.shopName}
                    </Text>
                  </View>
                  <Badge variant="warning">
                    {queuedLabel(t, queuedActionByOrder.get(item.order.id))}
                  </Badge>
                </View>
                {(() => {
                  const failed = failedActionByOrder.get(item.order.id);
                  if (!failed) {
                    return (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 }}>
                        <Feather name="clock" size={13} color={colors.text.tertiary} />
                        <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.tertiary, flex: 1 }}>
                          {t("Записано на телефоне. Уйдёт на сервер, когда появится связь.", "Telefonga yozildi. Aloqa paydo bo'lganda serverga ketadi.")}
                        </Text>
                      </View>
                    );
                  }
                  return (
                    <View style={{ marginTop: 10 }}>
                      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
                        <Feather name="alert-circle" size={13} color={colors.status.danger} />
                        <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.status.danger, flex: 1 }}>
                          {t("Сервер отклонил", "Server rad etdi")}: {failed.error}
                        </Text>
                      </View>
                      <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
                        <TouchableOpacity
                          onPress={() => { void retryDeliveryAction(failed.id); }}
                          style={{ flex: 1, height: 40, borderRadius: Radii.lg, alignItems: "center", justifyContent: "center", backgroundColor: colors.brand.primaryDim }}
                        >
                          <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.sm, color: colors.brand.primary }}>{t("Повторить", "Qayta urinish")}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => Alert.alert(t("Убрать отметку?", "Belgi olib tashlansinmi?"), t(`Заказ ${item.order.orderNumber} вернётся в список, отметку придётся поставить заново.`, `Buyurtma ${item.order.orderNumber} ro'yxatga qaytadi, belgini qaytadan qo'yish kerak bo'ladi.`), [
                            { text: t("Отмена", "Bekor"), style: "cancel" },
                            { text: t("Убрать", "Olib tashlash"), style: "destructive", onPress: () => { void discardDeliveryAction(failed.id); } },
                          ])}
                          style={{ flex: 1, height: 40, borderRadius: Radii.lg, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.input }}
                        >
                          <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.sm, color: colors.text.secondary }}>{t("Убрать", "Olib tashlash")}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })()}
              </Card>
            );
          }
          if (item.type === "proof") {
            return <ProofRow entry={item.entry} colors={colors} onRetry={retryProof} onRemove={removeProof} />;
          }
          if (item.type === "later-header") {
            return (
              <Pressable
                testID="later-toggle"
                onPress={() => setLaterOpen(o => !o)}
                accessibilityRole="button"
                accessibilityState={{ expanded: item.open }}
                style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44, marginTop: 4 }}
              >
                <SectionHeader title={t(`ПЕРЕНЕСЕНО (${item.count})`, `KO'CHIRILGAN (${item.count})`)} />
                <Feather name={item.open ? "chevron-up" : "chevron-down"} size={18} color={colors.text.tertiary} />
              </Pressable>
            );
          }
          if (item.type === "later") {
            return <LaterCard order={item.order} colors={colors} onOpenMap={openMap} />;
          }
          if (item.type === "transit") {
            return (
              <DeliveryCard
                order={item.order}
                colors={colors}
                cashInput={cashInputs[item.order.id] ?? ""}
                onCashChange={handleCashChange}
                onOpenMap={openMap}
                onDeliver={handleDeliver}
                onOpenFull={handleOpenFull}
                onFail={handleFail}
                onShare={shareTracking}
                /*
                  Своя карточка, а не весь маршрут. Раньше сюда уходило общее
                  состояние мутации: курьер жал «Доставлено» на первой точке —
                  и надписи пропадали, а кнопки гасли сразу на ВСЕХ карточках
                  «в пути». На плохой связи это длилось секунды и выглядело
                  зависшим приложением.
                */
                isPending={markDel.isPending && markDel.variables?.order.id === item.order.id}
                failPending={markFail.isPending && markFail.variables?.order.id === item.order.id}
              />
            );
          }
          return (
            <AssignedCard
              order={item.order}
              colors={colors}
              onOpenMap={openMap}
              onTakeOut={handleTakeOut}
              onReschedule={handleReschedule}
              onShare={shareTracking}
              isPending={markOut.isPending && markOut.variables?.id === item.order.id}
            />
          );
        }}
      />
      <FailReasonSheet order={failFor?.order ?? null} mode={failFor?.mode} onCancel={() => setFailFor(null)} onConfirm={confirmFail} />
      <HandoverSheet
        order={proofFor}
        onSkip={() => setProofFor(null)}
        onSave={proof => { if (proofFor) void saveProof(proofFor, proof); }}
      />
    </View>
  );
}

/*
  Карточки маршрута обёрнуты в memo.

  Суммы наличных лежат в состоянии экрана, поэтому каждая набранная цифра
  перерисовывает его целиком. Без memo это означало перерисовку всех 30–60
  карточек с полями и кнопками на КАЖДУЮ цифру: на дешёвом телефоне в дверях
  магазина цифры появлялись в поле с задержкой. Работает это только пока
  пропсы не меняются по ссылке — обработчики выше поэтому и держатся в
  useCallback, а сумму карточка отдаёт обратно из своего пропса.
*/
const DeliveryCard = memo(function DeliveryCard({
  order, colors, cashInput, onCashChange, onOpenMap, onDeliver, onOpenFull, onFail, onShare, isPending, failPending,
}: {
  order: Delivery;
  colors: ThemeColors;
  cashInput: string;
  onCashChange: (orderId: number, value: string) => void;
  onOpenMap: (order: Delivery) => void;
  onDeliver: (order: Delivery, cashAmount: string) => void;
  /** Полное оформление: частичная оплата, срок долга, возврат по позициям. */
  onOpenFull: (order: Delivery) => void;
  onFail: (order: Delivery) => void;
  /** Ссылка «где мой заказ» — магазину. */
  onShare: (order: Delivery) => void;
  isPending: boolean;
  failPending: boolean;
}) {
  const t = useT();
  // Значок и вид плашки для незнакомого состояния — нейтральные, а не «назначен».
  const config = STATUS_CONFIG[order.deliveryStatus] ?? { icon: "help-circle" as const, variant: "info" as const };

  return (
    <Animated.View entering={FadeIn}>
      <Card style={{ marginBottom: 12, padding: 16 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
          <RouteHead order={order} colors={colors} />
          <Badge variant={config.variant}>
            {deliveryStatusLabel(order.deliveryStatus)}
          </Badge>
        </View>

        {order.shopAddress && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 8 }}>
            <Feather name="map-pin" size={12} color={colors.text.muted} />
            <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.text.muted }}>
              {order.shopAddress}{order.shopCity ? `, ${order.shopCity}` : ""}
            </Text>
          </View>
        )}

        <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary, marginBottom: 12 }}>
          {formatMoney(order.total)}
        </Text>

        <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
          {mapUrl(order) && (
            <Button variant="secondary" size="sm" icon="map-pin" onPress={() => onOpenMap(order)} style={{ flex: 1 }}>
              {t("На карте", "Xaritada")}
            </Button>
          )}
          <Button testID={`share-tracking-${order.id}`} variant="secondary" size="sm" icon="send" onPress={() => onShare(order)} style={{ flex: 1 }}>
            {t("Магазину", "Do'konga")}
          </Button>
        </View>

        <View style={{ borderTopWidth: 1, borderTopColor: colors.border.subtle, paddingTop: 12 }}>
          <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.text.muted, marginBottom: 6 }}>
            {t("Сумма наличных (необязательно)", "Naqd summa (ixtiyoriy)")}
          </Text>
          {/* decimal-pad, а не numeric: на Android у numeric часто нет
              разделителя дробной части, и копейки набрать нечем. */}
          <TextInput
            value={cashInput}
            onChangeText={value => onCashChange(order.id, value)}
            placeholder="0"
            keyboardType="decimal-pad"
            style={{
              backgroundColor: colors.bg.secondary,
              borderRadius: Radii.md,
              paddingHorizontal: 12,
              paddingVertical: 10,
              fontFamily: Typography.fontMedium,
              fontSize: Typography.size.sm,
              color: colors.text.primary,
              marginBottom: 12,
            }}
          />
          <Button variant="success" icon="check-circle" onPress={() => onDeliver(order, cashInput)} loading={isPending}>
            {t("Доставлено", "Yetkazildi")}
          </Button>
          <View style={{ marginTop: 8 }}>
            {/* Экран полного оформления существовал, но попасть на него было
                нельзя: маршрут order/deliver зарегистрирован, а перехода на
                него не было ни одного во всём приложении. Курьеру оставались
                только «Доставлено» и «Не доставлено», а частичная оплата,
                срок долга и возврат по позициям лежали мёртвым грузом. */}
            <Button variant="secondary" icon="edit-3" onPress={() => onOpenFull(order)}>
              {t("Оформить подробно", "Batafsil rasmiylashtirish")}
            </Button>
          </View>
          <View style={{ marginTop: 8 }}>
            <Button variant="danger" icon="x-circle" onPress={() => onFail(order)} loading={failPending}>
              {t("Не доставлено", "Yetkazilmadi")}
            </Button>
          </View>
        </View>
      </Card>
    </Animated.View>
  );
});

// Карточка «ожидает доставки» вынесена из тела экрана по той же причине:
// в списке она рисуется через renderItem, и без memo перерисовывалась бы
// вместе со всем маршрутом на каждую цифру в чужом поле наличных.
const AssignedCard = memo(function AssignedCard({
  order, colors, onOpenMap, onTakeOut, onReschedule, onShare, isPending,
}: {
  order: Delivery;
  colors: ThemeColors;
  onOpenMap: (order: Delivery) => void;
  onTakeOut: (order: Delivery) => void;
  /** Перенос до выезда — магазин сам попросил другой день. */
  onReschedule: (order: Delivery) => void;
  onShare: (order: Delivery) => void;
  isPending: boolean;
}) {
  const t = useT();
  return (
    <Card style={{ marginBottom: 12, padding: 16 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
        <RouteHead order={order} colors={colors} />
        <Badge variant={STATUS_CONFIG[order.deliveryStatus]?.variant ?? "default"}>
          {deliveryStatusLabel(order.deliveryStatus)}
        </Badge>
      </View>

      {order.shopAddress && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 8 }}>
          <Feather name="map-pin" size={12} color={colors.text.muted} />
          <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.xs, color: colors.text.muted }}>
            {order.shopAddress}{order.shopCity ? `, ${order.shopCity}` : ""}
          </Text>
        </View>
      )}

      <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary, marginBottom: 12 }}>
        {formatMoney(order.total)}
      </Text>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {mapUrl(order) && (
          <Button variant="secondary" size="sm" icon="map-pin" onPress={() => onOpenMap(order)} style={{ flex: 1 }}>
            {t("На карте", "Xaritada")}
          </Button>
        )}
        <Button variant="primary" size="sm" icon="truck" onPress={() => onTakeOut(order)} loading={isPending} style={{ flex: 1 }}>
          {t("Взять в доставку", "Yetkazishga olish")}
        </Button>
      </View>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
        <Button testID={`reschedule-${order.id}`} variant="secondary" size="sm" icon="calendar" onPress={() => onReschedule(order)} style={{ flex: 1 }}>
          {t("Перенести", "Ko'chirish")}
        </Button>
        <Button testID={`share-tracking-${order.id}`} variant="secondary" size="sm" icon="send" onPress={() => onShare(order)} style={{ flex: 1 }}>
          {t("Магазину", "Do'konga")}
        </Button>
      </View>
    </Card>
  );
});

/*
  Шапка карточки: место в маршруте, номер заказа, магазин и день доставки.

  Место — кружком с числом, если его задал диспетчер (routeSeq): курьер
  видит «третья точка», а не угадывает порядок по времени создания заказа.
  День — только если заказ переносили (plannedDeliveryDate): «Перенесено на
  сегодня» объясняет, почему вчерашний заказ снова в маршруте.
*/
function RouteHead({ order, colors }: { order: Delivery; colors: ThemeColors }) {
  const t = useT();
  const lang = useLang();
  return (
    <View style={{ flex: 1, flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
      {order.routeSeq != null && (
        <View
          testID={`route-seq-${order.id}`}
          accessibilityLabel={t(`Точка маршрута ${order.routeSeq}`, `Marshrut nuqtasi ${order.routeSeq}`)}
          style={{ minWidth: 28, height: 28, paddingHorizontal: 6, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.brand.primaryDim }}
        >
          <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.sm, color: colors.accent.primary }}>{order.routeSeq}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary }}>
          {order.orderNumber}
        </Text>
        <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.muted, marginTop: 2 }}>
          {order.shopName}
        </Text>
        {order.status === "pending" && (
          /* Заказ ждёт решения офиса (скидка выше порога, просрочка магазина):
             везти рано — сервер его отдаёт, а карточка молчала. */
          <View testID={`held-${order.id}`} style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 }}>
            <Feather name="clock" size={12} color={colors.status.warning} />
            <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.xs, color: colors.status.warning }}>
              {t("Ждёт офиса — везти рано", "Ofis qarorini kutmoqda — olib borishga erta")}
            </Text>
          </View>
        )}
        {order.plannedDeliveryDate ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 }}>
            <Feather name="calendar" size={12} color={colors.text.tertiary} />
            <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.xs, color: colors.text.tertiary }}>
              {t("День доставки", "Yetkazish kuni")}: {dayLabel(order.plannedDeliveryDate.slice(0, 10), new Date(), lang)}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/*
  Перенесённый на другой день заказ — только посмотреть: сегодня его не
  везут, и кнопок у него нет. В свой день он вернётся в маршрут сам.
*/
const LaterCard = memo(function LaterCard({ order, colors, onOpenMap }: {
  order: Delivery;
  colors: ThemeColors;
  onOpenMap: (order: Delivery) => void;
}) {
  const t = useT();
  return (
    <Card style={{ marginBottom: 12, padding: 16, opacity: 0.85 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
        <RouteHead order={order} colors={colors} />
      </View>
      <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary }}>
        {formatMoney(order.total)}
      </Text>
      {mapUrl(order) && (
        <Button variant="secondary" size="sm" icon="map-pin" onPress={() => onOpenMap(order)} style={{ marginTop: 12 }}>
          {t("На карте", "Xaritada")}
        </Button>
      )}
    </Card>
  );
});

/*
  Строка неотправленного подтверждения вручения.

  Ждёт связи или отметки «Доставлено» — серым, без кнопок: уйдёт само.
  Отвергнуто сервером (неделя прошла, заказ не ваш) — красным, с
  «Повторить» и «Убрать», как отметки выше.
*/
const ProofRow = memo(function ProofRow({ entry, colors, onRetry, onRemove }: {
  entry: ProofEntry;
  colors: ThemeColors;
  onRetry: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const t = useT();
  const rejected = entry.status === "failed" && entry.retryable === false;
  const parts = [
    entry.photos.length > 0 ? t(`фото: ${entry.photos.length}`, `rasm: ${entry.photos.length}`) : null,
    entry.signature ? t("подпись", "imzo") : null,
    entry.recipientName ? entry.recipientName : null,
  ].filter(Boolean).join(" · ");
  const state = rejected
    ? t("Сервер отклонил", "Server rad etdi") + ": " + (entry.error ?? "")
    : entry.status === "waiting"
    ? t("Ждёт, пока уйдёт отметка «Доставлено».", "«Yetkazildi» belgisi ketishini kutmoqda.")
    : t("Записано на телефоне. Уйдёт на сервер, когда появится связь.", "Telefonga yozildi. Aloqa paydo bo'lganda serverga ketadi.");
  return (
    <Card style={{ marginBottom: 12, padding: 16, opacity: rejected ? 1 : 0.75 }}>
      <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary }}>
        {entry.orderNumber ?? `#${entry.orderId}`}
      </Text>
      <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.muted, marginTop: 2 }}>
        {[entry.shopName, parts].filter(Boolean).join(" — ")}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 10 }}>
        <Feather name={rejected ? "alert-circle" : "clock"} size={13} color={rejected ? colors.status.danger : colors.text.tertiary} />
        <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: rejected ? colors.status.danger : colors.text.tertiary, flex: 1 }}>
          {state}
        </Text>
      </View>
      {rejected && (
        <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
          <TouchableOpacity
            onPress={() => { void onRetry(entry.id); }}
            style={{ flex: 1, height: 44, borderRadius: Radii.lg, alignItems: "center", justifyContent: "center", backgroundColor: colors.brand.primaryDim }}
          >
            <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.sm, color: colors.brand.primary }}>{t("Повторить", "Qayta urinish")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => Alert.alert(t("Убрать подтверждение?", "Tasdiq olib tashlansinmi?"), t("Фото и подпись удалятся с телефона.", "Rasm va imzo telefondan o'chiriladi."), [
              { text: t("Отмена", "Bekor"), style: "cancel" },
              { text: t("Убрать", "Olib tashlash"), style: "destructive", onPress: () => { void onRemove(entry.id); } },
            ])}
            style={{ flex: 1, height: 44, borderRadius: Radii.lg, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.input }}
          >
            <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.sm, color: colors.text.secondary }}>{t("Убрать", "Olib tashlash")}</Text>
          </TouchableOpacity>
        </View>
      )}
    </Card>
  );
});
