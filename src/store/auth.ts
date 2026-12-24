import { AppState, Platform } from "react-native";
import { create } from "zustand";
import { SecureStore } from "../storage";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getMe, login as apiLogin, logout as apiLogout, User } from "../api";
import { lockIfIdle } from "../lib/idle-lock";
import { renewSession, sessionKey } from "../lib/session";
import { sweepDrafts } from "../lib/user-draft";
import { forgetOtherOwnersCopies } from "../lib/offline-copy";

interface AuthState {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  /** Вход закончил сервер, а не человек: экран входа говорит об этом и подставляет почту. */
  ended: { email: string } | null;
  login: (email: string, password: string, tenantId?: number, code?: string) => Promise<void>;
  loginWithBiometric: () => Promise<boolean>;
  logout: () => Promise<void>;
  hydrate: () => Promise<void>;
  updateUser: (patch: Partial<User>) => void;
}

/** Last known profile, so a session survives opening the app without signal. */
const CACHED_USER_KEY = "cached_user";

/**
 * Did the server actually reject this session, or did we just fail to reach it?
 *
 * Only the first justifies throwing the token away. Agents work in places with
 * no signal, and treating "request failed" as "you are logged out" is what made
 * them re-enter their password most mornings: getMe() throws the same way for a
 * dead connection as for an expired token, and hydrate() deleted the token on
 * any throw at all.
 *
 * axios sets `response` only when a reply came back. No response means the
 * request never landed — DNS, timeout, airplane mode — and the token is very
 * probably still perfectly valid.
 */
function isAuthRejection(e: unknown): boolean {
  const status = (e as { response?: { status?: number } })?.response?.status;
  return status === 401 || status === 403;
}

async function readCachedUser(): Promise<User | null> {
  try {
    const raw = await SecureStore.getItemAsync(CACHED_USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

/**
 * Номер человека из профиля на телефоне: null — профиля нет, undefined — не
 * прочитался (связка ключей iPhone заперта, пока экран заблокирован).
 *
 * Нужен очередям, чтобы привязать записи прежних сборок без хозяина
 * (adoptOwnerless в store/offline). Два «нет» различаются намеренно: «профиля
 * нет» — запись ничья навсегда, «не прочитался» — решать рано.
 */
export async function cachedProfileId(): Promise<number | null | undefined> {
  let raw: string | null;
  try { raw = await SecureStore.getItemAsync(CACHED_USER_KEY); } catch { return undefined; }
  try {
    const id = raw ? (JSON.parse(raw) as { id?: unknown }).id : null;
    return typeof id === "number" ? id : null;
  } catch { return null; }
}

/**
 * Номер хозяина точек GPS — рядом с профилем, но в AsyncStorage.
 *
 * Фоновая задача узнавала хозяина из SecureStore, а связка ключей iPhone по
 * умолчанию закрыта, пока экран заблокирован, — то есть ровно тогда, когда
 * телефон в кармане и GPS работает. Чтение бросало, хозяина не было, и вся
 * пачка точек выбрасывалась. Номер человека — не секрет. Пишется и стирается
 * там же, где профиль, читается в backgroundLocation.ts (sessionOwner).
 */
const GPS_OWNER_KEY = "gps_owner";

/**
 * Записи прежних сборок, так и не получившие хозяина, — уходящему профилю.
 *
 * Хозяина им даёт чтение очереди по профилю на телефоне (adoptOwnerless в
 * store/offline). Но на iPhone с запертой связкой ключей профиль не читается,
 * и запись остаётся ничьей до следующего чтения — а к нему профиль мог стать
 * чужим: вошёл Б, и заказ агента А ушёл бы под Б. Поэтому, пока профиль ещё
 * прежний, ничьё отдаётся ему. Не прочитался и сейчас — вошедшему; нет и
 * его — никому (NO_OWNER): другому человеку запись не достаётся никогда.
 */
async function settleOwnerlessWork(): Promise<void> {
  try {
    // require, а не импорт: очереди сами импортируют этот файл (так же
    // сделан backgroundLocation в stopTrackingOnSignOut).
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useOfflineStore, NO_OWNER } = require("./offline") as typeof import("./offline");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useVisitQueue } = require("./visit-queue") as typeof import("./visit-queue");
    const ownerId = (await cachedProfileId()) ?? useAuthStore.getState().user?.id ?? NO_OWNER;
    await Promise.all([useOfflineStore.getState().settleOwnerless(ownerId), useVisitQueue.getState().settleOwnerless(ownerId)]);
  } catch (e) {
    if (__DEV__) console.warn("Не удалось привязать записи без хозяина:", e); // i18n-ignore: журнал разработчика, не экран
  }
}

async function writeCachedUser(user: User | null): Promise<void> {
  // Профиль стирается (вход другого, выход, отказ сессии) — ничьё сперва ему.
  if (!user) await settleOwnerlessWork();
  try {
    // Без снимка, вложенного строкой: хранилище ключей рассчитано на пару
    // килобайт, и профиль с ним мог не лечь вовсе — запуск без связи тогда
    // кончался экраном входа.
    if (user) await SecureStore.setItemAsync(CACHED_USER_KEY, JSON.stringify(user.avatar?.startsWith("data:") ? { ...user, avatar: null } : user));
    else await SecureStore.deleteItemAsync(CACHED_USER_KEY);
  } catch { /* cache is best-effort */ }
  await rememberOwner(user);
}

async function rememberOwner(user: User | null): Promise<void> {
  await (user ? AsyncStorage.setItem(GPS_OWNER_KEY, String(user.id)) : AsyncStorage.removeItem(GPS_OWNER_KEY)).catch(() => {});
}

/**
 * Стереть кэши, показанные предыдущему пользователю.
 *
 * Здесь только то, что можно получить заново. Очереди отправки не входят: они
 * содержат работу, которой ещё нет на сервере.
 *
 * Экспортируется, потому что сессия заканчивается не только через logout().
 * Куда чаще она просто перестаёт действовать: токен истёк, учётку отозвали — и
 * перехватчик ответа 401 (src/api.ts) гасит сессию, минуя эту функцию.
 *
 * Черновики заказа и визита больше не стираются: они лежат под номером
 * человека (lib/user-draft), чужой их не найдёт, а свой после повторного
 * входа продолжит. Раньше 401 от истёкшего токена стирал мерчандайзеру
 * чек-лист на двести позиций. Уходят только старые ключи без человека и
 * просроченные.
 */
export async function clearUserScopedCaches(): Promise<void> {
  const exact = ["cached_products", "recent_shops"];
  for (const key of exact) {
    await AsyncStorage.removeItem(key).catch(() => {});
  }
  await sweepDrafts();
}

/**
 * Снять с телефона фоновый сбор координат вместе с уходящим агентом.
 *
 * Телефон в поле сменный: точки снимались у человека, которого уже нет в
 * системе, и первая удачная отправка следующего вошедшего заливала их под его
 * именем — сервер берёт автора из ключа входа.
 *
 * Буфер точек НЕ стирается: каждая помечена хозяином и ждёт его. И согласие на
 * слежение остаётся за человеком (backgroundLocation, wantsTracking): войдя
 * снова, он продолжает, а сменщику чужое согласие не достаётся.
 */
export async function stopTrackingOnSignOut(): Promise<void> {
  try {
    // Загружается по требованию: модуль тянет нативные expo-task-manager,
    // expo-location и expo-battery, а этот файл импортируется отовсюду. Именно
    // require: динамический import в тестах без отдельного флага не работает.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { stopBackgroundTracking, settleUnownedPoints } = require("../backgroundLocation") as typeof import("../backgroundLocation");
    await stopBackgroundTracking();
    // Сначала остановить задачу, потом разбирать: иначе она допишет точку после.
    await settleUnownedPoints();
  } catch (e) {
    if (__DEV__) console.warn("Не удалось остановить фоновый трекинг при выходе:", e); // i18n-ignore: журнал разработчика, не экран
  }
  // Общий на телефон признак прежней версии: чей он, после выхода уже не узнать.
  await AsyncStorage.removeItem("gps_auto_track").catch(() => {});
}

/**
 * Сессию отозвал сервер (401/403): погасить сессию и фоновый GPS.
 *
 * Пути отзыва три — перехватчик 401 в api.ts, hydrate() и вход по
 * биометрии, — и до этого только logout() останавливал фоновый GPS. После
 * 401 задача продолжала снимать точки, и следующий вошедший на том же
 * сменном телефоне заливал чужой след под своим токеном — сервер берёт
 * автора из сессии.
 *
 * Работа человека не трогается: очереди заказов и отметок, буфер точек и
 * черновики помечены владельцем и ждут, пока он войдёт снова.
 */
export async function endSessionLocally(): Promise<void> {
  await SecureStore.deleteItemAsync("session_token").catch(() => {});
  await writeCachedUser(null);
  await clearUserScopedCaches();
  await stopTrackingOnSignOut();
}

/** iPhone разбудил приложение в кармане: хранилище ключей откроется, когда разблокируют экран. */
function whenAwake(run: () => void): void {
  const sub = AppState.addEventListener("change", state => {
    if (state !== "active") return;
    sub.remove();
    run();
  });
}

/**
 * Жив ли вход и тот ли это человек: его могли отключить, сменить имя или роль.
 * Сервер не ответил — остаёмся на том, что знаем. Возвращает, ответил ли.
 */
async function confirmSession(): Promise<boolean> {
  const key = await sessionKey();
  if (!key) return true;
  const { getState: get, setState: set } = useAuthStore;
  try {
    const user = await getMe();
    // Пока шёл ответ, человек мог выйти или войти другим.
    if ((await sessionKey()) !== key) return true;
    await writeCachedUser(user);
    const same = JSON.stringify(get().user) === JSON.stringify(user);
    set({ ...(same ? null : { user }), isAuthenticated: true, isLoading: false });
    return true;
  } catch (e) {
    if (!isAuthRejection(e)) return false;
    const now = await sessionKey();
    if (now && now !== key) return true;
    const email = get().user?.email;
    await endSessionLocally();
    set(s => ({ user: null, isAuthenticated: false, isLoading: false, ended: email ? { email } : s.ended }));
    return true;
  }
}

/**
 * Приложение закрыто, а система разбудила его ради точки на карте: экранов нет,
 * hydrate никто не звал, и очереди не знали бы, чьи они.
 */
export async function wakeSession(): Promise<void> {
  const who = () => useAuthStore.getState().user;
  if (who() || !(await sessionKey())) return;
  const user = await readCachedUser();
  if (user && !who()) useAuthStore.setState({ user });
}

/** Сверить вход с сервером и продлить ключ, если пора. По очереди: новый ключ не должен сбить сверку. */
export async function checkSession(): Promise<void> {
  if (await confirmSession()) await renewSession();
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isLoading: true,
  isAuthenticated: false,
  ended: null,

  /**
   * Запуск: сразу по последнему известному профилю, сервер — следом.
   *
   * Раньше экран ждал ответа: на плохой связи приложение по пятнадцать секунд
   * стояло пустым, хотя маршрут, каталог и заказы лежали в самом телефоне.
   */
  hydrate: async () => {
    set({ isLoading: true });
    const key = await sessionKey();
    if (key === undefined && Platform.OS === "ios" && AppState.currentState !== "active") {
      whenAwake(() => { void get().hydrate(); });
      return;
    }
    if (!key) {
      set({ user: null, isLoading: false, isAuthenticated: false });
      return;
    }
    // Замок — раньше экранов: иначе содержимое мелькало бы до него.
    await lockIfIdle();
    const known = await readCachedUser();
    if (known) {
      // Номер хозяина GPS у поставленных до этой версии в AsyncStorage не лежал.
      await rememberOwner(known);
      set({ user: known, isAuthenticated: true, isLoading: false });
      await checkSession();
      return;
    }
    // Профиля на телефоне нет — кто это, скажет только сервер. Ключ остаётся:
    // он, скорее всего, жив, и войти по нему можно будет, когда появится связь.
    await checkSession();
    if (get().isLoading) set({ user: null, isAuthenticated: false, isLoading: false });
  },

  login: async (email, password, tenantId, code) => {
    // Вход чистит кэши предыдущей сессии независимо от того, чем она
    // закончилась: через logout() — далеко не всегда, чаще токен просто
    // перестаёт действовать, и перехватчик 401 уводит на логин, минуя logout.
    // Чистится до запроса: даже если сеть отвалится посередине, чужого на
    // телефоне уже нет.
    await clearUserScopedCaches();
    // Профиль прежнего человека — тоже до запроса. По нему буфер GPS решает,
    // чьи точки отправлять (backgroundLocation.ts): между новым токеном и
    // записью нового профиля точки прежнего ушли бы под чужим токеном.
    await writeCachedUser(null);
    // И фоновый GPS предыдущего человека: если его сессия кончилась не через
    // logout(), задача всё ещё копит точки, и первая же удачная отправка
    // нового вошедшего залила бы их под его именем.
    await stopTrackingOnSignOut();

    const result = await apiLogin(email, password, tenantId, code);

    if (result?.user) {
      await writeCachedUser(result.user);
      // Копии каталога прежних людей — вон (lib/offline-copy); их работа остаётся.
      await forgetOtherOwnersCopies(result.user.id);
      set({ user: result.user, isAuthenticated: true, ended: null });
    } else {
      throw new Error('No user data in response');
    }
  },

  /** По отпечатку входят тем же ключом. false — ключа больше нет; связь пропала — ошибка, а не «сессия истекла». */
  loginWithBiometric: async () => {
    if (!(await sessionKey())) return false;
    if (await confirmSession()) {
      void renewSession();
      return get().isAuthenticated;
    }
    const known = await readCachedUser();
    if (!known) throw new Error("Network Error");
    set({ user: known, isAuthenticated: true, isLoading: false });
    return true;
  },

  logout: async () => {
    try { await apiLogout(); }
    catch (e) { if (__DEV__) console.warn("Logout API call failed (non-blocking):", e); }
    // Deliberate sign-out, so the cached profile goes too — otherwise the next
    // launch would restore the previous user from cache.
    await writeCachedUser(null);

    // Всё, что показывалось предыдущему пользователю, уходит вместе с ним.
    //
    // Телефон в поле часто общий: агент сдаёт смену и передаёт его сменщику.
    // Без этой очистки следующий вошедший первые секунды видел чужой каталог и
    // чужие недавние магазины. Черновики заказа и визита лежат под номером
    // человека (lib/user-draft) — чужой их не найдёт, а свой продолжит.
    //
    // Очереди отправки и буфер точек GPS здесь НЕ трогаются намеренно. Это
    // несделанная работа, ещё не дошедшая до сервера, — и стирать её при
    // выходе значит терять смену человека. Они помечены автором (ownerId) и
    // просто ждут, пока он войдёт снова.
    await clearUserScopedCaches();

    // Фоновый сбор координат — тоже «предыдущий пользователь»: он продолжал
    // работать и после выхода, снимая точки человека, которого уже нет.
    await stopTrackingOnSignOut();

    set({ user: null, isAuthenticated: false, ended: null });
  },

  // Locally patch the user object after a successful profile edit (name/phone/etc.)
  // so screens reading `user` from this store see the change immediately —
  // this store, not react-query, is the source of truth for the logged-in user.
  updateUser: (patch) => {
    const { user } = get();
    if (!user) return;
    const next = { ...user, ...patch };
    set({ user: next });
    // И на телефоне: запуск показывает профиль отсюда раньше, чем ответит сервер.
    void writeCachedUser(next);
  },
}));
