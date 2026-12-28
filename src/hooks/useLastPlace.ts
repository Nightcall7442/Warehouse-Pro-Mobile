import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useNavigationContainerRef } from "expo-router";
import { CommonActions } from "expo-router/react-navigation";
import { keepPlace, onPageStays, openedPlain, placeOf, sayAllIsHere, takePlace, withPlace, type Place } from "../lib/last-place";
import { recoverShot, type Recovered } from "../lib/lost-shot";
import { useAuthStore } from "../store/auth";
import { restoreCart } from "../store/cart";
import { useOfflineStore } from "../store/offline";
import { useShopQueue } from "../store/shop-queue";
import { useVisitQueue } from "../store/visit-queue";

/** Дольше заставку не держим: прежнее место — удобство, а не повод ждать. */
const PATIENCE_MS = 5_000;

/**
 * Из камеры возвращаются в ту же анкету, но снимок лёг в её черновик
 * (lib/lost-shot): набранное страница возьмёт оттуда, без вопроса.
 */
function afterCamera(place: Place | null, shot: Recovered | null): Place | null {
  const form = shot === "shop" ? "shop/new" : shot === "report" ? "merchandiser/visit" : null;
  if (!form) return place;
  const { tabs, pages } = place ?? { tabs: [{ name: "index" }], pages: [] };
  const top = pages.at(-1);
  if (top?.name === form) return { tabs, pages: [...pages.slice(0, -1), { name: form, params: { ...top.params, resume: "1" } }] };
  // Отчёту нужен магазин, а его знает только запись о месте. Анкете — ничего.
  return shot === "shop" ? { tabs, pages: [...pages, { name: form, params: { resume: "1" } }] } : place;
}

/** Отвергнутый заказ или магазин, который исправляли, ещё ждёт. Ушёл — страница открылась бы пустой, как для нового. */
function stillWaits({ name, params }: Place["pages"][number]): boolean {
  const { fix } = (params ?? {}) as { fix?: string };
  if (!fix) return true;
  return name === "shop/new" ? useShopQueue.getState().shops.some(s => String(s.localId) === fix) : useOfflineStore.getState().orders.some(o => o.id === fix && !o.synced);
}

async function whereWeWere(): Promise<Place | null> {
  const { user } = useAuthStore.getState();
  const [kept, shot] = await Promise.all([takePlace(user), user ? recoverShot(user.id) : null]);
  const place = afterCamera(kept, shot);
  if (!user || !place?.pages.length) return place;
  // Очередь и корзину страницы читают один раз, при открытии.
  await Promise.all([useOfflineStore.getState().load(), useShopQueue.getState().load(), useVisitQueue.getState().load(), restoreCart(user.id)]);
  const gone = place.pages.findIndex(page => !stillWaits(page));
  return gone < 0 ? place : { ...place, pages: place.pages.slice(0, gone) };
}

/** Поставить прежние экраны. Не вышло — откроется «Главная»: застрять на заставке хуже. */
function standThere(navigation: ReturnType<typeof useNavigationContainerRef>, place: Place): void {
  try {
    const root = navigation.getRootState();
    // О страницах, которых ещё не рисовали, getRootState молчит; чем открыли приложение, видно в getState.
    if (!root || !openedPlain(navigation.getState())) return;
    navigation.dispatch({ ...CommonActions.reset(withPlace(root, place)), target: root.key });
    if (place.pages.at(-1)?.work !== undefined) sayAllIsHere();
  } catch { /* запись не та — с неё не начать */ }
}

/**
 * Кто вошёл, спрашивают у хранилища, а не у отрисовки. Окно закрыли, а код жив —
 * идёт слежение: первая отрисовка помнит прежний вход, хотя корень уже читает его
 * заново. Место прочли бы и стёрли при прежнем, а при новом нашли бы пусто.
 */
function whenKnown(then: () => void): () => void {
  if (!useAuthStore.getState().isLoading) { then(); return () => {}; }
  const off = useAuthStore.subscribe(({ isLoading }) => { if (!isLoading) { off(); then(); } });
  return off;
}

/**
 * Телефон закрыл приложение, пока человек говорил по телефону, — открыть его там же.
 *
 * Прежние экраны ставятся до первой отрисовки: «Главная» не мелькает и не
 * грузится зря. Нажатое уведомление ложится поверх, как и в живом приложении.
 *
 * Звать после того, как корень начал читать вход (hydrate).
 *
 * @returns Решено, с чего начинать. До этого стоит заставка.
 */
export function useLastPlace(): boolean {
  const navigation = useNavigationContainerRef();
  const [placed, setPlaced] = useState(false);

  useEffect(() => {
    let left = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = whenKnown(() => {
      const tired = new Promise<null>(done => { timer = setTimeout(() => done(null), PATIENCE_MS); });
      void Promise.race([whereWeWere().catch(() => null), tired]).then(place => {
        clearTimeout(timer);
        if (left) return;
        if (place) standThere(navigation, place);
        setPlaced(true);
      });
    });
    return () => { left = true; off(); clearTimeout(timer); };
  }, [navigation]);

  useEffect(() => {
    if (!placed) return;
    let away = AppState.currentState === "background";
    const keep = () => { void keepPlace(placeOf(navigation.getRootState()), useAuthStore.getState().user); };
    if (away) keep();
    const app = AppState.addEventListener("change", state => {
      if (state === "background") { away = true; keep(); }
      else if (state === "active") { away = false; void keepPlace(null, null); }
    });
    // Ответ сервера приходит и свёрнутому приложению: заказ ушёл — его страница закрылась, не приняли — осталась.
    const again = () => { if (away) keep(); };
    const moved = navigation.addListener("state", again);
    const stays = onPageStays(again);
    return () => { app.remove(); moved(); stays(); };
  }, [placed, navigation]);

  return placed;
}
