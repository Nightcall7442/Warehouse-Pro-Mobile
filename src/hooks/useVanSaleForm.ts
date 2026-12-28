/**
 * Продажа с машины: магазин → товар → деньги. Экран только показывает.
 *
 * Сумму считает сервер (van.quote): у магазина может быть свой прайс-лист и
 * цена от количества. Водитель называет её вслух и берёт деньги, поэтому до
 * ответа сервера продать нельзя, а сервер откажет, если цена с тех пор
 * изменилась. Сама продажа ложится сперва на телефон (store/van-queue).
 */
import { useCallback, useMemo, useState } from "react";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { getVanDay, getVanQuote, type Product, type VanItem, type VanShop } from "../api";
import { useT } from "../i18n";
import { bumpLine, putLine, stepDown, stepUp, type CartLine } from "../lib/cart";
import { errorText } from "../lib/error-text";
import { formatQty } from "../lib/units";
import { vanGoods, vanMoney, type VanMoney } from "../lib/van-sale";
import { afterQueued, useMyQueuedSales } from "../store/van-queue";
import { useCloseScreen } from "./useCloseScreen";
import { useDebounce } from "./useDebounce";
import { useLeaveGuard } from "./useLeaveGuard";
import { useSteps } from "./useSteps";
import { useVanSale } from "./useVanSale";
import { useBroughtBack, useWorkAtHand } from "./useWorkAtHand";

export type SellStep = "shop" | "goods" | "money";

interface SaleAtHand { shop: VanShop | null; lines: CartLine[]; money: VanMoney; steps: SellStep[] }

/** Обычная продажа — вся сумма наличными. */
const USUAL: VanMoney = { given: "full", sum: "", way: "cash" };
/** Больше позиций за раз сервер не считает. */
const QUOTE_MAX = 300;
/**
 * Пока едет новый ответ, на месте цены прежнего — но только того же магазина:
 * у соседнего свой прайс-лист. Номер магазина — четвёртый в ключе запроса.
 */
const ofShop = (id: number | undefined) => <T,>(was: T | undefined, from: { queryKey: readonly unknown[] } | undefined) => (from?.queryKey[3] === id ? was : undefined);

export function useVanSaleForm(vanId: number) {
  const t = useT();
  const router = useRouter();
  const close = useCloseScreen();
  const was = useBroughtBack<SaleAtHand>();
  const { steps, dir, go, back } = useSteps<SellStep>(() => was?.steps ?? "shop", () => router.back());
  const [shop, setShop] = useState<VanShop | null>(was?.shop ?? null);
  const [raw, setRaw] = useState<CartLine[]>(was?.lines ?? []);
  const [form, setForm] = useState<VanMoney>(was?.money ?? USUAL);
  const set = useCallback((change: Partial<VanMoney>) => setForm(was => ({ ...was, ...change })), []);

  const day = useQuery({ queryKey: ["van", "day", vanId], queryFn: () => getVanDay(vanId), enabled: vanId > 0, retry: false, refetchOnMount: "always" });
  // Отданное без связи из кузова уже ушло, хотя сервер о нём ещё не знает.
  const queued = useMyQueuedSales(vanId);
  const loaded = day.data?.lines;
  const stock = useMemo(() => loaded && afterQueued(loaded, queued).filter(l => l.onHand > 0), [loaded, queued]);

  // Цены этого магазина на весь кузов — сразу: водитель называет их раньше, чем набирает.
  const ids = stock?.map(l => l.productId).join() ?? "";
  const each = useQuery({
    queryKey: ["van", "prices", vanId, shop?.id, ids],
    queryFn: () => getVanQuote({ vanId, shopId: shop!.id, items: stock!.slice(0, QUOTE_MAX).map(l => ({ productId: l.productId, quantity: 1 })) }),
    enabled: shop !== null && ids !== "", retry: false, staleTime: 5 * 60_000, placeholderData: ofShop(shop?.id),
  });

  const items = useMemo((): VanItem[] => raw.map(l => ({ productId: l.productId, quantity: Number(l.quantity) })), [raw]);
  // Сумму спрашиваем, когда набор перестал меняться: десять нажатий на «+» — один запрос.
  const basket = JSON.stringify(items);
  const settled = useDebounce(basket, 300);
  const inVan = useMemo(() => new Map(stock?.map(l => [l.productId, l])), [stock]);
  const short = stock && raw.find(l => Number(l.quantity) > (inVan.get(l.productId)?.sellable ?? 0));
  const canQuote = shop !== null && items.length > 0 && !short;
  const quote = useQuery({
    queryKey: ["van", "quote", vanId, shop?.id, settled],
    queryFn: () => getVanQuote({ vanId, shopId: shop!.id, items: JSON.parse(settled) as VanItem[] }),
    // Прежний ответ держит на месте цены строк; итогом он не считается.
    enabled: canQuote && settled === basket, retry: false, staleTime: 0, placeholderData: ofShop(shop?.id),
  });
  // Пока сервер не посчитал — «неизвестно», а не ноль и не прежняя сумма.
  const total = items.length === 0 ? 0 : canQuote && settled === basket && !quote.isPlaceholderData ? quote.data?.total ?? null : null;

  const values = useMemo(() => new Map(raw.map(l => [l.productId, Number(l.quantity)])), [raw]);
  // За штуку — на весь кузов, а на набранное — цена за набранное количество.
  const known = new Map(each.data?.lines.map(l => [l.productId, l.price]));
  for (const l of quote.data?.lines ?? []) if (values.has(l.productId)) known.set(l.productId, l.price);
  // Ответ приходит на каждый набор, а цены в нём чаще те же: список товаров из-за него не перерисовывается.
  const priced = JSON.stringify([...known]);
  const prices = useMemo(() => new Map(JSON.parse(priced) as [number, number][]), [priced]);
  const goods = useMemo(() => stock && vanGoods(stock, prices), [stock, prices]);
  // Строки — с ценой этого магазина и нынешним остатком. Цену, с которой товар набрали, не берём: магазин могли сменить.
  const lines = useMemo(() => raw.map(l => ({ ...l, unitPrice: prices.get(l.productId) ?? inVan.get(l.productId)?.unitPrice ?? l.unitPrice, available: stock ? inVan.get(l.productId)?.sellable ?? 0 : l.available })), [raw, prices, stock, inVan]);

  // Правки — от прежнего состояния: два быстрых «+» подряд — это плюс два.
  const bump = useCallback((p: Product, delta: number) => setRaw(was => bumpLine(was, p, delta)), []);
  const put = useCallback((p: Product, amount: number) => setRaw(was => putLine(was, p, amount)), []);
  const step = useCallback((id: number, up: boolean) => setRaw(was => was.map(l => (l.productId === id ? { ...l, quantity: (up ? stepUp : stepDown)(l.quantity) } : l))), []);
  const drop = useCallback((id: number) => setRaw(was => was.filter(l => l.productId !== id)), []);
  const pickShop = (next: VanShop) => { setShop(next); go(raw.length > 0 ? "money" : "goods"); };

  const money = vanMoney(total, form);
  const has = short ? inVan.get(short.productId)?.sellable ?? 0 : 0;
  /** Почему продать нельзя — словами рядом с кнопкой. */
  const problem = raw.length === 0 ? t("Добавьте хотя бы один товар", "Kamida bitta mahsulot qo'shing")
    : short ? t(`«${short.name}»: в машине ${formatQty(has)}, в продаже ${formatQty(short.quantity)}`, `«${short.name}»: mashinada ${formatQty(has)}, sotuvda ${formatQty(short.quantity)}`)
    : canQuote && quote.isError ? errorText(quote.error)
    : money.problem;

  const { selling, sell } = useVanSale();
  const leave = useLeaveGuard(raw.length > 0, { title: t("Продажа не закончена", "Sotuv tugallanmagan"), text: t("Набранный товар не сохранится.", "Tanlangan tovar saqlanmaydi.") });
  /** Продажа записана: страница закрывается, вернись она — продали бы второй раз. */
  const [sold, setSold] = useState(false);
  useWorkAtHand(selling || sold ? null : raw.length > 0 || steps.length > 1 ? { shop, lines: raw, money: form, steps } satisfies SaleAtHand : undefined);
  const ready = shop !== null && total !== null && !quote.isFetching && problem === null;
  const submit = async () => {
    if (!ready || selling) return;
    if (await sell({ vanId, shop: { id: shop.id, name: shop.name }, items, method: money.method, paid: money.paid, total })) { setSold(true); leave(); close(); return; }
    // Отказ бывает из-за цены или остатка — показать нынешние.
    void day.refetch();
    void each.refetch();
    void quote.refetch();
  };

  return {
    steps, dir, go, back, shop, pickShop, day, goods,
    lines, values, bump, put, step, drop,
    form, set, money, total, problem, ready, selling, submit,
    /** Сервер не ответил на вопрос о сумме — спросить ещё раз. */
    askAgain: canQuote && quote.isError ? () => { void quote.refetch(); } : undefined, asking: quote.isFetching,
  };
}

export type VanSaleForm = ReturnType<typeof useVanSaleForm>;
