/**
 * Круг вокруг последней точки: вышел из него — телефон будит приложение, даже закрытое.
 *
 * Вместе с приложением Android закрывает и службу, которая держит съёмку, а вернуть её
 * может только открытое приложение. Без неё место приходит несколько раз в час: человек
 * объехал пять магазинов, а на карте у руководителя стоит у первого.
 *
 * За кругами следит не приложение, а службы Google. О выходе они говорят в среднем через
 * две-три минуты, и закрытому приложению тоже
 * (developer.android.com/develop/sensors-and-location/location/geofencing). Разбуженный
 * код снимает точку и проводит новый круг, уже вокруг неё. После перезагрузки телефона
 * круг возвращает сама библиотека.
 *
 * Нужно разрешение «Всегда»: без него круга нет, и всё как раньше. iPhone программу в
 * кармане сам не закрывает.
 */
import { Platform } from "react-native";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { EVERY_MS, ROUGH_M } from "./track-points";
import { kmBetween, type Spot } from "./way";

export const CIRCLE = "wake-circle-task";
/** Меньше ста пятидесяти метров Google не советует: место по Wi-Fi гуляет, и круг будил бы стоящего. */
const RADIUS_M = 200;
/** Выросший круг столько не срабатывал — мнимых выходов больше нет, и он снова мал. */
const QUIET_MS = 10 * 60_000;

interface Circle extends Spot { radius: number }

/**
 * Имена идут по очереди. У соседних кругов они разные: с одним на всех весть о прежнем,
 * дошедшую после нового, библиотека выдала бы за выход из нового — данные она берёт по
 * имени. И их немного: не снимись почему-то прежние, набралось бы сто, и дальше Google
 * молча перестал бы ставить. А круг со знакомым именем встаёт на место старого.
 */
const NAMES = 16;
let turn = Date.now() % NAMES;

/** Где круг сейчас и когда проведён вокруг точки. null — код запущен заново: круг, если он есть, провёл прежний. */
let circle: (Circle & { name: string; since: number }) | null = null;

async function draw({ latitude, longitude, radius }: Circle, since = Date.now()): Promise<void> {
  turn = (turn + 1) % NAMES;
  const name = `circle-${turn}`;
  circle = { latitude, longitude, radius, name, since };
  try {
    await Location.startGeofencingAsync(CIRCLE, [{ identifier: name, latitude, longitude, radius, notifyOnEnter: false, notifyOnExit: true }]);
  } catch {
    // «Всегда» не разрешено. Разрешат — круг проведёт следующая же точка.
    circle = null;
  }
}

/** Пришли точки: человек отошёл от середины круга — круг переезжает за ним. */
export async function circleAround(points: readonly { lat: number; lng: number; accuracy: number }[]): Promise<void> {
  if (Platform.OS !== "android") return;
  // Приблизительная точка — не место, а район: круг встал бы в стороне и сработал сразу.
  const last = points.filter(p => p.accuracy <= ROUGH_M).at(-1);
  if (!last) return;
  const here = { latitude: last.lat, longitude: last.lng };
  const small = circle && (circle.radius === RADIUS_M || Math.abs(Date.now() - circle.since) < QUIET_MS);
  if (circle && small && 1000 * kmBetween(circle, here) < RADIUS_M / 2) return;
  await draw({ ...here, radius: RADIUS_M });
}

/**
 * Телефон говорит: вышел из круга. true — пора снять точку.
 *
 * Сработавший круг второй раз не сработает, а место может и не найтись, поэтому на смену
 * ему сразу встаёт вдвое больший. Он же не даёт кружить без конца: спутники и вышки связи
 * расходятся иной раз на километры, и маленький круг срабатывал бы снова и снова, пока не
 * сел бы телефон.
 *
 * Сработал раньше, чем нужна следующая точка, — точки нет, но круг встаёт там, где человек
 * сейчас: остановись он внутри большего, о магазине телефон промолчал бы. Спутники ради
 * этого не нужны: раз телефон заметил выход, место он только что узнал.
 */
export async function leftCircle(data: unknown): Promise<boolean> {
  const { eventType, region } = (data ?? {}) as { eventType?: Location.GeofencingEventType; region?: Circle & { identifier: string } };
  if (eventType !== Location.GeofencingEventType.Exit || !region) return false;
  // Весть о прежнем круге: пока она шла, точка уже провела новый.
  if (circle && circle.name !== region.identifier) return false;
  // Модуль: часы телефона переводят и назад.
  const early = circle && Math.abs(Date.now() - circle.since) < EVERY_MS ? circle.since : undefined;
  await draw({ ...region, radius: 2 * region.radius }, early);
  if (early === undefined) return true;
  const now = await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: ROUGH_M }).catch(() => null);
  if (now && 1000 * kmBetween(region, now.coords) > region.radius) await draw({ latitude: now.coords.latitude, longitude: now.coords.longitude, radius: RADIUS_M }, early);
  return false;
}

/** Геолокацию в телефоне выключали, и службы Google сняли все круги: новый проведёт следующая точка. */
export function circleLost(): void {
  circle = null;
}

/** Слежение выключено: кругу стоять незачем. */
export async function dropCircle(): Promise<void> {
  circle = null;
  if (Platform.OS !== "android") return;
  try {
    // Не stopGeofencingAsync: тот отказывает, если «Всегда» успели отобрать.
    if (await TaskManager.isTaskRegisteredAsync(CIRCLE)) await TaskManager.unregisterTaskAsync(CIRCLE);
  } catch (e) {
    if (__DEV__) console.log("Failed to drop the wake circle:", e);
  }
}
