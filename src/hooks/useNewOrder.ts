/**
 * Новый заказ: магазин, строки, черновик и отправка. Экран только показывает.
 *
 * Шаги складываются в след, как страницы: «назад» ведёт туда, откуда пришли.
 * Заказ с карточки магазина начинается сразу с товаров, а набранный в каталоге
 * после выбора магазина — сразу с проверки: товары уже набраны.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { skipToken, useQuery } from "@tanstack/react-query";
import { getRepeatDraft, type Product, type Shop } from "../api";
import { useT } from "../i18n";
import { bumpLine, parseStock, putLine, stepDown, stepUp, type CartLine } from "../lib/cart";
import { formatQty } from "../lib/units";
import { haptic } from "../lib/haptics";
import { linePrice, lineTotalBeforeDiscount, orderTotals } from "../lib/order-money";
import { plural } from "../lib/plural";
import { fillLikeLastTime, linesFromRepeatParam, skippedFromParam } from "../lib/repeat-order";
import { dots } from "../lib/text";
import { clearUserDraft, orderDraftSlot, ownOrderDrafts } from "../lib/user-draft";
import { useAuthStore } from "../store/auth";
import { myCartLines, useCartStore } from "../store/cart";
import { isLocalShopId, resolveShopId, uuidv4 } from "../store/offline";
import { addRecentShop } from "../store/recentShops";
import { notify } from "../store/toast";
import { useAutoDraft } from "./useAutoDraft";
import { useCatalog } from "./useCatalog";
import { useCloseScreen } from "./useCloseScreen";
import { useHardwareBack } from "./useHardwareBack";
import { useSendOrder } from "./useSendOrder";
import { useSwipeBack } from "./useSwipeBack";

export type OrderStep = "shop" | "goods" | "check";
export type PayWay = "cash" | "card" | "transfer" | "debt";

/** Больше сервер не примет — и узнавать об этом после набора поздно. */
const LINES_MAX = 100;

// Черновик лежит под номером агента (lib/user-draft): переживает 401 и повторный
// вход, а сменщику на том же телефоне не показывается.
interface OrderDraft {
  shop: Shop | null;
  lines: CartLine[];
  notes: string;
  paymentMethod: string;
  /* Необязательное: черновики прежних сборок обязаны восстанавливаться. */
  promisedAt?: string | null;
  /** Ключ заказа: продолженный черновик — тот же заказ, а не второй. */
  orderKey?: string;
  /** Строки из корзины каталога: заказ уйдёт — корзина опустеет. */
  fromCart?: boolean;
}

export function useNewOrder() {
  const router = useRouter();
  const t = useT();
  const params = useLocalSearchParams<{ shopId?: string; shopName?: string; fromCart?: string; repeatOf?: string; repeatLines?: string; repeatSkipped?: string }>();
  /*
    Черновик — того, кто открыл экран, и это не меняется до закрытия.
    Считалось заново при каждой отрисовке, и смена входа при открытом экране
    записала бы позиции агента А под ключ Б, и Б получил бы «Продолжить
    черновик?» с чужим заказом. После 401 (вошедшего нет) черновик по-прежнему
    пишется А: его работа ждёт его возвращения.
  */
  const userId = useAuthStore(s => s.user?.id);
  const [ownerId] = useState(userId);

  const [picked, setPicked] = useState<Shop | null>(params.shopId ? ({ id: Number(params.shopId), name: params.shopName ?? "" } as Shop) : null);
  // Корзина — только своя: чужая, оставшаяся в памяти от прежнего входа, не
  // оформляется под вошедшим. «Повторить» — состав того заказа (lib/repeat-order).
  const [raw, setRaw] = useState<CartLine[]>(() => (params.fromCart ? myCartLines().map(l => ({ ...l })) : linesFromRepeatParam(params.repeatLines)));
  const [startLines] = useState(raw);
  const [notes, setNotes] = useState("");
  const [payWay, setPayWay] = useState<PayWay>("cash");
  /*
    Когда обещали привезти. null и остаётся null, пока агент не нажал сам:
    подставленный срок был бы его обещанием магазину, которого он не давал,
    и просрочкой, которой не было.
  */
  const [promisedAt, setPromisedAt] = useState<string | null>(null);
  /** Открыт с готовыми строками — корзина, повтор: предлагать поверх них черновик незачем. */
  const seeded = !!(params.fromCart || params.repeatLines);
  const [draftChecked, setDraftChecked] = useState(seeded);
  const [fromCart, setFromCart] = useState(Boolean(params.fromCart));
  // Одна форма — один заказ — один ключ. Ответ сервера потерялся, нажали ещё
  // раз, продолжили черновик завтра — сервер узнает заказ и второго не создаст.
  const [orderKey, setOrderKey] = useState(uuidv4);

  // ── Шаги ──────────────────────────────────────────────────────────────────
  const [{ steps, dir }, setTrail] = useState<{ steps: OrderStep[]; dir: -1 | 0 | 1 }>({ steps: [!picked ? "shop" : raw.length > 0 ? "check" : "goods"], dir: 0 });
  /** Шаг уже пройден — вернуться к нему, нет — встать дальше. */
  const go = useCallback((step: OrderStep) => setTrail(was => {
    const at = was.steps.indexOf(step);
    return at < 0 ? { steps: [...was.steps, step], dir: 1 } : { steps: was.steps.slice(0, at + 1), dir: -1 };
  }), []);
  const inner = steps.length > 1;
  const back = () => { if (inner) setTrail(was => ({ steps: was.steps.slice(0, -1), dir: -1 })); else router.back(); };
  // «Назад» на телефоне — как стрелка: на шаг назад, а не вон из заказа.
  useHardwareBack(inner, back);
  useSwipeBack(!inner);

  // ── Магазин и его цены ────────────────────────────────────────────────────
  const sid = picked ? resolveShopId(picked.id) : undefined;
  const shopId = sid != null && !isLocalShopId(sid) ? sid : undefined;
  // С карточки магазина приходят номер и имя; адрес и долг — из списка, если он уже загружен.
  const { data: active } = useQuery<Shop[]>({ queryKey: ["availableShops"], queryFn: skipToken });
  const { data: mine } = useQuery<Shop[]>({ queryKey: ["shops"], queryFn: skipToken });
  const shop = picked && ((active ?? mine)?.find(s => s.id === sid) ?? picked);
  const pickShop = (next: Shop) => {
    setPicked(next);
    // Недавние — удобство: не записались, выбор всё равно состоялся.
    void addRecentShop(next.id);
    go(raw.length > 0 ? "check" : "goods");
  };

  // Каталог — МАГАЗИНА заказа: строки приходят и с чужой ценой — корзина набрана
  // по карточке, а магазин можно сменить. Ступени («от 10 — 8500») у каждого
  // свои, и с ценами другого строка не должна уехать ни в «Итог», ни в очередь.
  const catalog = useCatalog(picked !== null, shopId);
  // Цены карточки вместо магазинных строки не переставляют: ступени магазина,
  // набранные со связью, они бы стёрли.
  const prices = catalog.cardPrices ? undefined : catalog.products;
  const { fromCopy } = catalog;

  /**
   * Строки с ценой магазина и свежим остатком.
   *
   * Подстановка считается при отрисовке, а не пишется в состояние: состояние
   * принадлежит агенту. Остаток — из каталога: в корзине и черновике он
   * вчерашний, и заказ не пускал товар, который уже привезли. Копия каталога
   * бывает старше строки, поэтому из неё — только если у строки остатка нет.
   */
  const lines = useMemo(() => {
    if (!prices) return raw;
    const byId = new Map(prices.map(p => [p.id, p]));
    return raw.map(l => {
      const product = byId.get(l.productId);
      if (!product) return l;
      const stock = parseStock(product.available);
      return {
        ...l,
        name: l.name || product.name,
        unitPrice: Number(product.unitPrice) || l.unitPrice,
        tiers: product.tiers ?? null,
        available: fromCopy ? l.available ?? stock : stock ?? l.available,
        unit: l.unit ?? product.unit,
      };
    });
  }, [raw, prices, fromCopy]);

  // Правки — от прежнего состояния: два быстрых «+» подряд — это плюс два.
  const bump = useCallback((p: Product, delta: number) => setRaw(was => bumpLine(was, p, delta)), []);
  const put = useCallback((p: Product, amount: number, discount?: string) => setRaw(was => putLine(was, p, amount, discount)), []);
  const step = useCallback((id: number, up: boolean) => setRaw(was => was.map(l => (l.productId === id ? { ...l, quantity: (up ? stepUp : stepDown)(l.quantity) } : l))), []);
  const drop = useCallback((id: number) => setRaw(was => was.filter(l => l.productId !== id)), []);

  /*
    «В прошлый раз» — подсказка сервера (order.repeatDraft): сколько магазин брал
    в среднем за три последних заказа этого агента. Только подсказка: не пришла —
    экран тот же, что без неё, поэтому ни ошибки, ни повтора, ни копии.
  */
  const { data: repeatHint } = useQuery({
    queryKey: ["repeatDraft", "shop", shopId ?? 0],
    queryFn: () => getRepeatDraft({ shopId: shopId as number }),
    enabled: shopId != null,
    retry: false,
  });
  const hint = repeatHint && repeatHint.shop.id === shopId ? repeatHint : null;
  /** Одним нажатием, ДОПОЛНЕНИЕМ: набранное агентом не трогается (lib/repeat-order.ts). */
  const likeLastTime = () => {
    const r = fillLikeLastTime(lines, hint?.lastTime, catalog.products);
    if (r.added > 0) { setRaw(r.lines); haptic("success"); }
    const said = dots(
      r.added > 0 && t(`Добавлено из прошлого раза: ${r.added}`, `O'tgan safardan qo'shildi: ${r.added}`),
      r.kept > 0 && t(`уже в заказе, не тронуто: ${r.kept}`, `buyurtmada bor, o'zgartirilmadi: ${r.kept}`),
      r.missing > 0 && t(`нет на складе: ${r.missing}`, `omborda yo'q: ${r.missing}`),
    );
    if (said) notify.info(said);
  };

  // ── Черновик ──────────────────────────────────────────────────────────────
  const draft = useMemo<OrderDraft | null>(
    () => (draftChecked && lines.length > 0 ? { shop: picked, lines, notes, paymentMethod: payWay, promisedAt, orderKey, fromCart } : null),
    [draftChecked, picked, lines, notes, payWay, promisedAt, orderKey, fromCart],
  );
  const draftSlot = useMemo(() => orderDraftSlot(ownerId, picked?.id), [ownerId, picked?.id]);
  const autoDraft = useAutoDraft(draftSlot, draft, raw !== startLines || notes !== "",
    () => notify.info(t("Заказ не отправлен — сохранён черновиком. Откройте «Новый заказ», чтобы продолжить.", "Buyurtma yuborilmadi — qoralama sifatida saqlandi. Davom etish uchun «Yangi buyurtma»ni oching.")));

  // Есть отложенный — предложить: для этого магазина, а без магазина самый свежий.
  useEffect(() => {
    if (seeded) return;
    let left = false;
    const wanted = params.shopId ? resolveShopId(Number(params.shopId)) : null;
    void ownOrderDrafts<OrderDraft>(ownerId).then(found => {
      if (left) return;
      setDraftChecked(true);
      const kept = found.find(({ draft: d }) => d.lines?.length > 0 && (wanted == null || (d.shop != null && resolveShopId(d.shop.id) === wanted)));
      if (!kept) return;
      const { slot, draft: d } = kept;
      const forShop = d.shop ? t(` для ${d.shop.name}`, `: ${d.shop.name}`) : "";
      const n = d.lines.length;
      Alert.alert(
        t("Продолжить черновик?", "Qoralamani davom ettirasizmi?"),
        t(`Найден неотправленный заказ${forShop} (${n} ${plural(n, "товар", "товара", "товаров")})`, `Yuborilmagan buyurtma topildi${forShop} (${n} ta mahsulot)`),
        [
          { text: t("Начать заново", "Yangidan boshlash"), style: "cancel", onPress: () => { void clearUserDraft(slot); } },
          { text: t("Продолжить", "Davom etish"), onPress: () => {
            autoDraft.continued(slot);
            setPicked(d.shop);
            setRaw(d.lines);
            setNotes(d.notes);
            setPayWay(d.paymentMethod as PayWay);
            setPromisedAt(d.promisedAt ?? null);
            setFromCart(d.fromCart === true);
            if (d.orderKey) setOrderKey(d.orderKey);
            if (d.shop) go("check");
          } },
        ],
      );
    });
    return () => { left = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- спрашивается один раз, при открытии
  }, []);

  // ── Итог и отправка ───────────────────────────────────────────────────────
  const { subtotal: total, totalQty: units } = useMemo(() => orderTotals(lines), [lines]);
  const before = useMemo(() => lines.reduce((s, l) => s + lineTotalBeforeDiscount(l), 0), [lines]);
  // Сервер хранит одну скидку на заказ и сам считает сумму по своим ценам:
  // скидки строк сводятся в один процент, при котором выйдет та же сумма.
  // toFixed — 7 %, а не 7.000000000000001: иначе скидка ровно на разрешённом
  // пороге уходила на утверждение офиса.
  const discount = before > 0 ? Number((((before - total) / before) * 100).toFixed(9)) : 0;

  // Ноль на складе тоже ловится здесь. Неизвестный остаток не мешает: это не
  // «ноль», а проверку всё равно повторит сервер.
  const short = lines.find(l => l.available != null && Number(l.quantity) > l.available);
  /** Почему подтвердить нельзя — словами рядом с кнопкой, а не просто погасшей кнопкой. */
  const blocked = lines.length === 0 ? t("Добавьте хотя бы один товар", "Kamida bitta mahsulot qo'shing")
    : lines.length > LINES_MAX ? t(`В одном заказе до ${LINES_MAX} товаров — остальные оформите вторым`, `Bitta buyurtmada ${LINES_MAX} tagacha mahsulot — qolganini ikkinchisida rasmiylashtiring`)
    : short ? t(`«${short.name}»: на складе ${formatQty(short.available!)}, в заказе ${formatQty(short.quantity)}`, `«${short.name}»: omborda ${formatQty(short.available!)}, buyurtmada ${formatQty(short.quantity)}`)
    : lines.some(l => !(Number(l.quantity) > 0)) ? t("Укажите количество больше нуля для каждого товара", "Har bir mahsulot uchun noldan katta miqdor kiriting")
    : null;

  const { sending, send } = useSendOrder();
  const close = useCloseScreen();
  const submit = async () => {
    if (!picked || blocked) return;
    const input = {
      // Магазин с телефона мог уже уйти, пока набирали заказ, — тогда id настоящий.
      shopId: resolveShopId(picked.id), notes, paymentMethod: payWay,
      idempotencyKey: orderKey,
      promisedDeliveryAt: promisedAt ?? undefined,
      discount,
      items: lines.map(l => ({ productId: l.productId, quantity: Number(l.quantity), unitPrice: linePrice(l), discount: Math.max(0, Number(l.discount || 0)) })),
    };
    // quotedTotal — сумма, которую агент видит и называет: в очередь уходит она,
    // иначе при отправке «цена изменилась» на ровном месте.
    const gone = await send({ input, shopName: picked.name ?? "", quotedTotal: total }, autoDraft.sent);
    if (gone == null) return;
    // Отказ или нет места: набранное остаётся на экране и снова черновиком.
    if (!gone) { autoDraft.back(); return; }
    // Строки были из корзины каталога — своё она отработала. Заказ, набранный
    // мимо неё, корзину не трогает: в ней может ждать другой магазин.
    if (fromCart && ownerId != null) useCartStore.getState().clear(ownerId);
    close();
  };

  return {
    steps, dir, go, back,
    shop, pickShop, catalog, hint, likeLastTime,
    repeatOf: params.repeatOf, repeatSkipped: useMemo(() => skippedFromParam(params.repeatSkipped), [params.repeatSkipped]),
    lines, values: useMemo(() => new Map(lines.map(l => [l.productId, Number(l.quantity || 0)])), [lines]),
    bump, put, step, drop,
    notes, setNotes, payWay, setPayWay, promisedAt, setPromisedAt,
    total, before, units, blocked, sending, submit,
  };
}

export type NewOrder = ReturnType<typeof useNewOrder>;
