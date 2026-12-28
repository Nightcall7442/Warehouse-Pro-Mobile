/**
 * Место, с которого человека увёл звонок.
 *
 * Свёрнутое приложение телефон закрывает сам, когда ему нужна память: звонок,
 * переписка, навигатор — и через пару минут оно открывалось на «Главной».
 * Заказ ждал черновиком, но к нему заново шли через список и карточку
 * магазина, и так после каждого звонка.
 *
 * Место записывается, только когда приложение уходит с экрана, и стирается,
 * когда возвращается. Упавшее или зависшее у человека в руках записать ничего
 * не успевает и откроется на «Главной», а не на том же сломанном экране. С
 * экрана ошибки возвращать тоже некуда: страниц под ним уже нет.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CLIENT_VERSION } from "../api";
import { tt } from "../i18n";
import { notify } from "../store/toast";

const KEY = "last_place";
/** Дольше — это уже новое дело, а не прерванное: его начинают с «Главной». */
const FRESH_MS = 60 * 60 * 1000;
/** Вкладки лежат в самом низу, страницы — поверх них. */
const TABS = "(tabs)";
const HOME = "index";

interface Route { key?: string; name: string; params?: object; state?: State }
/** Состояние навигатора — насколько оно нужно здесь. */
export interface State { index?: number; routes: readonly Route[]; history?: readonly unknown[] }

interface Stop { name: string; params?: object }
/** work — набранное на странице (hooks/useWorkAtHand). */
interface Page extends Stop { work?: unknown }
/** Вкладки — в том порядке, в каком по ним возвращаются: открытая последней. Страницы — снизу вверх. */
export interface Place { tabs: Stop[]; pages: Page[] }
interface Who { id: number; role: string }
interface Kept extends Place { version: string; ownerId: number; role: string; at: number }

/** Набранное на открытых страницах, по номеру страницы. Спрашивается, когда приложение уходит с экрана. */
const atHand = new Map<string, () => unknown>();
/** Набранное, с которым страница открывается снова. */
const back = new Map<string, unknown>();
let times = 0;

export function holdWork(page: string, read: () => unknown): () => void {
  atHand.set(page, read);
  // Набранное теперь живёт на странице. Нарисуют её форму заново — прежняя сумма поверх новой не встанет.
  back.delete(page);
  return () => { atHand.delete(page); };
}
export const workFor = (page: string): unknown => back.get(page);
/** Что набрано на странице сейчас. Её ещё не нарисовали — то, с чем она откроется. */
const workOn = (page: string): unknown => { const read = atHand.get(page); return read ? read() : back.get(page); };

const staying = new Set<() => void>();
/** Страница закрывалась и осталась: сервер отказал. В записи о месте её уже нет, а набранное на ней больше не лежит нигде. */
export const pageStays = (): void => staying.forEach(tell => tell());
export function onPageStays(tell: () => void): () => void {
  staying.add(tell);
  return () => { staying.delete(tell); };
}

/** Коротко: длинное на крупном шрифте обрывалось раньше, чем доходило до «на месте». */
export const sayAllIsHere = (): void => notify.info(tt("Телефон закрыл приложение. Всё набранное на месте.", "Telefon ilovani yopdi. Kiritilganlarning hammasi joyida."));

function tabsOf(state: State | undefined): Stop[] {
  if (!state) return [{ name: HOME }];
  const open = state.routes[state.index ?? state.routes.length - 1];
  const before = (state.history ?? []).flatMap(h => state.routes.filter(r => r !== open && r.key === (h as { key?: string }).key));
  return [...before, open].map(({ name, params }) => ({ name, params }));
}

/** Где человек сейчас. null — возвращать некуда: он на «Главной» или ещё не вошёл. */
export function placeOf(root: State | undefined): Place | null {
  const routes = root?.routes.at(-1)?.state?.routes ?? [];
  const bottom = routes.findLastIndex(r => r.name === TABS);
  if (bottom < 0) return null;
  const tabs = tabsOf(routes[bottom].state);
  const pages: Page[] = [];
  for (const { key, name, params } of routes.slice(bottom + 1)) {
    const work = workOn(key ?? "");
    // Страница уходит сама: заказ отправляется. Вернуть надо ту, что под ней.
    if (work === null) break;
    pages.push({ name, params, work });
  }
  return pages.length === 0 && tabs.at(-1)?.name === HOME ? null : { tabs, pages };
}

/** Приложение открыли значком, а не ссылкой на страницу. */
export function openedPlain(root: State | undefined): boolean {
  const routes = root?.routes.at(-1)?.state?.routes ?? [];
  return routes.length === 0 || (routes.length === 1 && routes[0].name === TABS && (routes[0].state?.routes.at(-1)?.name ?? HOME) === HOME);
}

/**
 * Прежние экраны — внутрь корня, который уже стоит: сменись и он, приложение
 * запускалось бы дважды.
 *
 * Номера вкладок свои: по ним роутер находит, куда вела «назад». С SDK 58 он
 * захочет состояние целиком (stale: false, routeNames) — тогда дополнить здесь.
 */
export function withPlace<S extends State>(root: S, { tabs, pages }: Place): S {
  back.clear();
  times += 1;
  const tabKey = (name: string) => `tab-${name}`;
  const state: State = {
    routes: [
      {
        name: TABS,
        state: {
          index: tabs.length - 1,
          routes: tabs.map(({ name, params }) => ({ key: tabKey(name), name, params })),
          history: tabs.map(({ name }) => ({ type: "route", key: tabKey(name) })),
        },
      },
      ...pages.map(({ name, params, work }, i) => {
        const key = `back${times}-${i}`;
        if (work !== undefined) back.set(key, work);
        return { key, name, params };
      }),
    ],
  };
  return { ...root, routes: root.routes.map((route, i) => (i === root.routes.length - 1 ? { ...route, state } : route)) };
}

/** Записать место; возвращать некуда — стереть прежнее. */
export async function keepPlace(place: Place | null, who: Who | null): Promise<void> {
  try {
    if (!place || !who) await AsyncStorage.removeItem(KEY);
    else await AsyncStorage.setItem(KEY, JSON.stringify({ ...place, version: CLIENT_VERSION, ownerId: who.id, role: who.role, at: Date.now() } satisfies Kept));
  } catch { /* не записалось — откроется на «Главной», как раньше */ }
}

/** Прочитать место и сразу стереть: упадёт оно — второй раз туда не откроемся. */
export async function takePlace(who: Who | null): Promise<Place | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    await AsyncStorage.removeItem(KEY);
    const { version, ownerId, role, at, tabs, pages } = JSON.parse(raw) as Kept;
    const ago = Date.now() - at;
    // Телефон бывает общий на смену, а должность могли поменять: чужое и прежнее место не открываем.
    if (!who || ownerId !== who.id || role !== who.role || !(ago >= 0 && ago <= FRESH_MS)) return null;
    // Приложение обновляется само. Место новая версия найдёт, а набранное в прежней может и не понять.
    return { tabs, pages: version === CLIENT_VERSION ? pages : pages.map(({ name, params }) => ({ name, params })) };
  } catch { return null; }
}
