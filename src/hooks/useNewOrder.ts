/**
 * Новый заказ: магазин, строки, черновик и отправка. Экран только показывает.
 *
 * Шаги складываются в след, как страницы: «назад» ведёт туда, откуда пришли.
 * Заказ с карточки магазина начинается сразу с товаров, а набранный в каталоге
 * после выбора магазина — сразу с проверки: товары уже набраны.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { skipToken, useQuery } from "@tanstack/react-query";
import { getRepeatDraft, type AgentSummary, type Product, type Shop } from "../api";
import { useT } from "../i18n";
import { ask } from "../lib/ask";
import { bumpLine, fitStock, parseStock, putLine, stepDown, stepUp, type CartLine } from "../lib/cart";
import { formatQty } from "../lib/units";
import { haptic } from "../lib/haptics";
import { linePrice, lineTotalBeforeDiscount, orderTotals } from "../lib/order-money";
import { plural } from "../lib/plural";
import { queuedLines } from "../lib/queued-lines";
import { fillLikeLastTime, linesFromRepeatParam, skippedFromParam } from "../lib/repeat-order";
import { dots } from "../lib/text";
import { clearUserDraft, orderDraftSlot, ownOrderDrafts } from "../lib/user-draft";
import { useAuthStore } from "../store/auth";
import { myCartLines, useCartStore } from "../store/cart";
import { isLocalShopId, isOwnedBy, resolveShopId, useOfflineStore, uuidv4 } from "../store/offline";
import { addRecentShop } from "../store/recentShops";
import { orderShopWait, useShopQueue } from "../store/shop-queue";
import { notify } from "../store/toast";
import { useAutoDraft } from "./useAutoDraft";
import { useCatalog } from "./useCatalog";
import { useCloseScreen } from "./useCloseScreen";
import { useSendOrder } from "./useSendOrder";
import { useSteps } from "./useSteps";
import { useBroughtBack, useWorkAtHand } from "./useWorkAtHand";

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
  seller?: AgentSummary | null;
  /** Ключ заказа: продолженный черновик — тот же заказ, а не второй. */
  orderKey?: string;
  /** Строки из корзины каталога: заказ уйдёт — корзина опустеет. */
  fromCart?: boolean;
}

/** Заказ, на котором телефон закрыл приложение: набранное и шаг, где остановились. */
interface OrderAtHand extends OrderDraft {
  steps: OrderStep[];
  /** Правил ли человек: нетронутое черновиком не оставляем. */
  touched: boolean;
  /** Поверх заказа открыта анкета нового магазина. */
  adding: boolean;
}

/** Обещанный час, который уже прошёл, — не обещание: пусть агент договорится заново. */
const stillAhead = (iso?: string | null): string | null => (iso && new Date(iso).getTime() > Date.now() ? iso : null);

export function useNewOrder() {
  const router = useRouter();
  const t = useT();
  const params = useLocalSearchParams<{ shopId?: string; shopName?: string; fromCart?: string; repeatOf?: string; repeatLines?: string; repeatSkipped?: string; fix?: string }>();
  /*
    Черновик — того, кто открыл экран, и это не меняется до закрытия.
    Считалось заново при каждой отрисовке, и смена входа при открытом экране
    записала бы позиции агента А под ключ Б, и Б получил бы «Продолжить
    черновик?» с чужим заказом. После 401 (вошедшего нет) черновик по-прежнему
    пишется А: его работа ждёт его возвращения.
  */
  const userId = useAuthStore(s => s.user?.id);
  const [ownerId] = useState(userId);
  const was = useBroughtBack<OrderAtHand>();

  /*
    «Исправить» у заказа, который сервер не принял. Запись лежит в очереди, пока
    исправленный не подтвердят: ключ у них один, и новый сам встаёт на её место
    (store/offline, putOrder). Ушли с экрана ни с чем — заказ лежит, как лежал.
  */
  const [fixing] = useState(() => (params.fix ? useOfflineStore.getState().orders.find(o => o.id === params.fix && !o.synced && isOwnedBy(o, userId)) : undefined));

  const [picked, setPicked] = useState<Shop | null>(() => (was ? was.shop : fixing ? ({ id: fixing.input.shopId, name: fixing.shopName } as Shop)
    : params.shopId ? ({ id: Number(params.shopId), name: params.shopName ?? "" } as Shop) : null));
  // Корзина — только своя: чужая, оставшаяся в памяти от прежнего входа, не
  // оформляется под вошедшим. «Повторить» — состав того заказа (lib/repeat-order).
  const [raw, setRaw] = useState<CartLine[]>(() => (was ? was.lines : fixing ? queuedLines(fixing) : params.fromCart ? myCartLines().map(l => ({ ...l })) : linesFromRepeatParam(params.repeatLines)));
  const [startLines] = useState(raw);
  const [notes, setNotes] = useState(was?.notes ?? fixing?.input.notes ?? "");
  const [startNotes] = useState(notes);
  const [payWay, setPayWay] = useState<PayWay>(((was?.paymentMethod ?? fixing?.input.paymentMethod) as PayWay | undefined) ?? "cash");
  /*
    Когда обещали привезти. null и остаётся null, пока агент не нажал сам:
    подставленный срок был бы его обещанием магазину, которого он не давал,
    и просрочкой, которой не было.
  */
  const [promisedAt, setPromisedAt] = useState<string | null>(() => stillAhead(was ? was.promisedAt : fixing?.input.promisedDeliveryAt));
  /** За кем числится продажа; null — за тем, кто оформляет. Выбирает только офис. */
  const [seller, setSeller] = useState<AgentSummary | null>(() => (was ? was.seller ?? null : fixing?.input.agentId ? { id: fixing.input.agentId, name: fixing.sellerName ?? `№ ${fixing.input.agentId}` } : null));
  /** Открыт с готовыми строками — корзина, повтор, прерванный заказ: предлагать поверх них черновик незачем. */
  const seeded = !!(was || params.fromCart || params.repeatLines);
  const [draftChecked, setDraftChecked] = useState(seeded);
  const [fromCart, setFromCart] = useState(was ? was.fromCart === true : Boolean(params.fromCart));
  // Одна форма — один заказ — один ключ. Ответ сервера потерялся, нажали ещё
  // раз, продолжили черновик завтра — сервер узнает заказ и второго не создаст.
  const [orderKey, setOrderKey] = useState(() => was?.orderKey ?? fixing?.input.idempotencyKey ?? uuidv4());

  // ── Шаги ──────────────────────────────────────────────────────────────────
  const { steps, dir, go, back } = useSteps<OrderStep>(() => was?.steps ?? (!picked ? "shop" : raw.length > 0 ? "check" : "goods"), () => router.back());

  // ── Магазин и его цены ────────────────────────────────────────────────────
  const sid = picked ? resolveShopId(picked.id) : undefined;
  const shopId = sid != null && !isLocalShopId(sid) ? sid : undefined;
  // С карточки магазина приходят номер и имя; адрес и долг — из списка, если он уже загружен.
  const { data: active } = useQuery<Shop[]>({ queryKey: ["availableShops"], queryFn: skipToken });
  const { data: mine } = useQuery<Shop[]>({ queryKey: ["shops"], queryFn: skipToken });
  const shop = picked && ((active ?? mine)?.find(s => s.id === sid) ?? picked);
  // Список для заказа пришёл без закрепления — его знает раздел «Магазины».
  const shopAgentId = shop?.agentId ?? mine?.find(s => s.id === sid)?.agentId;
  const pickShop = (next: Shop) => {
    setPicked(next);
    // Недавние — удобство: не записались, выбор всё равно состоялся.
    void addRecentShop(next.id);
    go(raw.length > 0 ? "check" : "goods");
  };
  // Точку завели отсюда — заказ на неё и начат: искать её в списке не заставляем.
  const [adding, setAdding] = useState(was?.adding ?? false);
  const addShop = () => { setAdding(true); router.push("/shop/new?order=1"); };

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
  const { data: repeatHint, isLoading: hintComing } = useQuery({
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
    () => (draftChecked && lines.length > 0 ? { shop: picked, lines, notes, paymentMethod: payWay, promisedAt, seller, orderKey, fromCart } : null),
    [draftChecked, picked, lines, notes, payWay, promisedAt, seller, orderKey, fromCart],
  );
  const draftAbout = fixing ? orderKey : picked?.id;
  const draftSlot = useMemo(() => orderDraftSlot(ownerId, draftAbout), [ownerId, draftAbout]);
  const touched = was?.touched === true || raw !== startLines || notes !== startNotes;
  const autoDraft = useAutoDraft(draftSlot, draft, touched,
    () => notify.info(useOfflineStore.getState().orders.some(o => !o.synced && o.input.idempotencyKey === orderKey)
      ? t("Правки сохранены. Заказ остался в «Не отправлено».", "O'zgarishlar saqlandi. Buyurtma «Yuborilmagan» bo'limida qoldi.")
      : t("Заказ не отправлен — сохранён черновиком. Откройте «Новый заказ», чтобы продолжить.", "Buyurtma yuborilmadi — qoralama sifatida saqlandi. Davom etish uchun «Yangi buyurtma»ni oching.")));

  // Есть отложенный — предложить: для этого магазина, а без магазина самый свежий.
  // Исправление, брошенное на полпути, — тот же заказ (ключ один): продолжается без вопроса.
  useEffect(() => {
    // Прерванный заказ лежит и черновиком: продолжаем его, а не заводим второй.
    if (was && draftSlot) autoDraft.continued(draftSlot);
    if (seeded) return;
    let left = false;
    const wanted = params.shopId ? resolveShopId(Number(params.shopId)) : null;
    void ownOrderDrafts<OrderDraft>(ownerId).then(found => {
      if (left) return;
      setDraftChecked(true);
      const kept = found.find(({ draft: d }) => d.lines?.length > 0
        && (fixing ? d.orderKey === orderKey : wanted == null || (d.shop != null && resolveShopId(d.shop.id) === wanted)));
      if (!kept) return;
      const { slot, draft: d } = kept;
      const proceed = () => {
        autoDraft.continued(slot);
        setPicked(d.shop);
        setRaw(d.lines);
        setNotes(d.notes);
        setPayWay(d.paymentMethod as PayWay);
        setPromisedAt(stillAhead(d.promisedAt));
        setSeller(d.seller ?? null);
        setFromCart(d.fromCart === true);
        if (d.orderKey) setOrderKey(d.orderKey);
        if (d.shop) go("check");
      };
      if (fixing) { proceed(); return; }
      const forShop = d.shop ? t(` для ${d.shop.name}`, `: ${d.shop.name}`) : "";
      const n = d.lines.length;
      ask(
        t("Продолжить черновик?", "Qoralamani davom ettirasizmi?"),
        t(`Найден неотправленный заказ${forShop} (${n} ${plural(n, "товар", "товара", "товаров")})`, `Yuborilmagan buyurtma topildi${forShop} (${n} ta mahsulot)`),
        [
          { text: t("Начать заново", "Yangidan boshlash"), style: "cancel", onPress: () => { void clearUserDraft(slot); } },
          { text: t("Продолжить", "Davom etish"), onPress: proceed },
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
  const short = lines.filter(l => l.available != null && Number(l.quantity) > l.available);
  /**
   * Всю нехватку одним нажатием: у оптового магазина «как в прошлый раз» бывает
   * больше остатка в каждой строке, и правили их по одной.
   */
  const takeWhatIs = () => {
    setRaw(was => fitStock(was, new Map(lines.map(l => [l.productId, l.available]))));
    haptic("success");
    const gone = short.filter(l => Number(l.available) <= 0).map(l => l.name).join(", ");
    if (gone) notify.info(t(`Нет на складе, убрано: ${gone}`, `Omborda yo'q, olib tashlandi: ${gone}`));
  };
  // Новый магазин, который сервер отверг: заказ на него не уйдёт никогда.
  const shops = useShopQueue(s => s.shops);
  const shopsLoaded = useShopQueue(s => s.loaded);
  const lost = sid != null && orderShopWait(sid, shops, shopsLoaded) === "blocked";
  /** Почему подтвердить нельзя — словами рядом с кнопкой, а не просто погасшей кнопкой. */
  const blocked = lines.length === 0 ? t("Добавьте хотя бы один товар", "Kamida bitta mahsulot qo'shing")
    : lines.length > LINES_MAX ? t(`В одном заказе до ${LINES_MAX} товаров — остальные оформите вторым`, `Bitta buyurtmada ${LINES_MAX} tagacha mahsulot — qolganini ikkinchisida rasmiylashtiring`)
    : short.length > 1 ? t(`Не хватает на складе: ${short.length} ${plural(short.length, "товар", "товара", "товаров")}`, `Omborda yetmaydi: ${short.length} ta tovar`)
    : short.length > 0 ? t(`«${short[0].name}»: на складе ${formatQty(short[0].available!)}, в заказе ${formatQty(short[0].quantity)}`, `«${short[0].name}»: omborda ${formatQty(short[0].available!)}, buyurtmada ${formatQty(short[0].quantity)}`)
    : lines.some(l => !(Number(l.quantity) > 0)) ? t("Укажите количество больше нуля для каждого товара", "Har bir mahsulot uchun noldan katta miqdor kiriting")
    : lost ? t("Этот магазин сервер не принял — выберите другой", "Bu do'konni server qabul qilmadi — boshqasini tanlang")
    : null;

  /** Почему сервер не принял — висит, пока не отправят снова: сообщение уже исчезло, а исправлять по нему. */
  const [refusal, setRefusal] = useState(fixing?.error || null);
  const { sending, send } = useSendOrder();
  const close = useCloseScreen();
  /** Заказ ушёл: страница закрывается, и открывать её снова незачем. */
  const [gone, setGone] = useState(false);
  useWorkAtHand(sending || gone ? null
    : touched || adding || steps.length > 1 ? { shop: picked, lines, notes, paymentMethod: payWay, promisedAt, seller, orderKey, fromCart, steps, touched, adding } satisfies OrderAtHand
    : undefined);
  const submit = async () => {
    if (!picked || blocked) return;
    const input = {
      // Магазин с телефона мог уже уйти, пока набирали заказ, — тогда id настоящий.
      shopId: resolveShopId(picked.id), notes, paymentMethod: payWay,
      idempotencyKey: orderKey,
      promisedDeliveryAt: promisedAt ?? undefined,
      agentId: seller?.id,
      discount,
      items: lines.map(l => ({ productId: l.productId, quantity: Number(l.quantity), unitPrice: linePrice(l), discount: Math.max(0, Number(l.discount || 0)) })),
    };
    // quotedTotal — сумма, которую агент видит и называет: в очередь уходит она,
    // иначе при отправке «цена изменилась» на ровном месте.
    const sent = await send({ input, shopName: picked.name ?? "", quotedTotal: total, lines, sellerName: seller?.name, takenAt: fixing?.createdAt }, autoDraft.sent);
    if (!sent) return;
    // Отказ или нет места: набранное остаётся на экране и снова черновиком.
    if (!sent.gone) { setRefusal(sent.why ?? null); autoDraft.back(); return; }
    // Строки были из корзины каталога — своё она отработала. Заказ, набранный
    // мимо неё, корзину не трогает: в ней может ждать другой магазин.
    if (fromCart && ownerId != null) useCartStore.getState().clear(ownerId);
    setGone(true);
    close();
  };

  return {
    steps, dir, go, back,
    shop, shopAgentId, pickShop, addShop, adding, catalog, hint, hintComing, likeLastTime,
    fixing: fixing !== undefined, refusal,
    repeatOf: params.repeatOf, repeatSkipped: useMemo(() => skippedFromParam(params.repeatSkipped), [params.repeatSkipped]),
    lines, values: useMemo(() => new Map(lines.map(l => [l.productId, Number(l.quantity || 0)])), [lines]),
    bump, put, step, drop,
    notes, setNotes, payWay, setPayWay, promisedAt, setPromisedAt, seller, setSeller,
    total, before, units, blocked, short: short.length > 0 && lines.length <= LINES_MAX, takeWhatIs, sending, submit,
  };
}

export type NewOrder = ReturnType<typeof useNewOrder>;
