/**
 * Дела человека на настоящем телефоне: общее у рабочего дня агента
 * (android-work.mjs), рейса курьера (android-courier.mjs), новой версии
 * (android-selfupdate.mjs) и приложения, закрытого телефоном (android-revive.mjs,
 * android-return.mjs).
 */
import { APP, back, byId, fell, front, height, name, press, pressRow, reach, say, says, screen, see, settled, shell, shot, sleep, start, tabsOf, tap, trouble } from "./phone.mjs";

/** Пока приложение открыто, накопленное пробует уйти раз в полминуты, потом в минуту, в две. */
export const PATIENT_S = 150;

/** Дождаться, пока на сервере станет так. */
export async function came(what, ready, seconds) {
  const until = Date.now() + seconds * 1000;
  while (!ready()) {
    if (Date.now() > until) { trouble(`не дошло до сервера за ${seconds} с`, [what], (await screen()).map(n => n.text).filter(Boolean).join("\n")); shot([what, "не дошло"]); return false; }
    await sleep(2000);
  }
  say(`  на сервере: ${what}`);
  return true;
}

/** Дело от начала до конца. Застряли — беда с тем, что было на экране, и следующее дело с чистого листа. */
export async function job(what, work) {
  say(what);
  try { return await work(); }
  catch (e) {
    const ui = await screen();
    if (await fell([what], ui)) return;
    shot([what, "застряли"]);
    trouble(`застряли: ${e.message}`, [what], ui.map(n => n.text).filter(Boolean).join("\n"));
    // Открытая анкета с вопросом «Выйти без сохранения?» держала бы и следующее дело.
    shell(`am force-stop ${APP}`);
    await start();
  }
}

/** Открылось ли: видны вкладки. */
export async function opened(seconds) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end;) if (tabsOf(await screen()).length >= 3) return true;
  return false;
}

/** У вкладки бывает счётчик, поэтому по началу подписи. */
export async function openTab(title, tries = 20) {
  for (let i = 1; i <= tries; i++) {
    const tab = tabsOf(await screen(600)).find(n => name(n).startsWith(title));
    if (tab) return press(tab);
    // Вкладок нет — это страница поверх них.
    if (i % 5 === 0) back();
  }
  throw new Error(`на экране нет вкладки «${title}»`);
}

export const SHOP = byId(/^order-shop-\d+$/);
const GOODS = byId(/^(like-last-time|add-\d+)$/);
export const number = n => n.id.match(/\d+/)[0];
/** Строки на виду: верхнюю наполовину закрывает заголовок, и касание достаётся ему. */
export const inView = rows => rows.filter(n => n.top > height * 0.3 && n.y < height * 0.85);

/**
 * Магазины встали по близости: в строке видно, сколько до неё. Место находится уже после
 * списка, и строки меняются местами, а обход смотрит на экран раз в три секунды и нажимал
 * туда, где магазин только что был, — заказ доставался соседу. Человек перестановку видит.
 */
const AWAY = /(^|[\s,])\d+(,\d)?\s(м|км|m|km)(?=[\s,]|$)/;
export async function placed(rows) {
  if (!(await see(n => rows(n) && [n.desc, ...n.words].some(w => AWAY.test(w)), 45))) say("  ? место не нашлось, магазины стоят по именам");
}

/** Заказ со вкладки «Заказы» — в магазин, которого нет в busy: взятый туда же и попадёт. */
export async function order(what, busy) {
  await openTab("Заказы");
  await tap("Новый заказ", byId("orders-new"));
  if (!(await see(SHOP))) throw new Error("на экране нет магазинов");
  await placed(SHOP);
  const free = await reach("магазин не из плана", n => SHOP(n) && !busy.has(number(n)));
  const [shop] = await settled(byId(free.id));
  if (!shop) throw new Error("магазин уехал с экрана");
  busy.add(number(shop));
  await pressRow("магазин", byId(shop.id), GOODS);
  await see(GOODS, 30);
  await pressRow("товары", GOODS, byId("picker-done"));
  await tap("Далее", byId("picker-done"));
  if (!(await see(byId("order-submit")))) throw new Error("на экране нет «Подтвердить заказ»");
  shot([what, "проверка"]);
  await tap("Подтвердить заказ", byId("order-submit"));
  for (let i = 0; i < 25 && (await screen(700)).some(byId("order-submit")); i++) if (i === 24) throw new Error("заказ не ушёл с экрана");
  shot([what, "отправлен"]);
}

/** Открыть камеру из анкеты магазина. На Android 7–9 она просит ещё и доступ к памяти. Камера эмулятора бывает, что падает сама, — тогда false. */
export async function openCamera() {
  // Своё камера эмулятора спросила бы сама, а на Android 10 после ответа падает.
  for (const p of ["CAMERA", "RECORD_AUDIO", "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION", "ACCESS_BACKGROUND_LOCATION", "READ_EXTERNAL_STORAGE", "WRITE_EXTERNAL_STORAGE"]) shell(`pm grant com.android.camera2 android.permission.${p}`);
  press(await reach("Фото", byId("shop-photo"), "up"));
  await tap("Сделать фото", says("Сделать фото"));
  for (let i = 0; i < 20 && !/camera/i.test(front()); i++) {
    const allow = (await screen(500)).find(n => n.press && /permission_allow/.test(n.id));
    if (allow) { say(`  телефон спросил: ${name(allow)}`); press(allow); }
  }
  if (/camera/i.test(front())) return true;
  if (!/launcher/i.test(front())) throw new Error("камера не открылась");
  say("  ? камера упала сама, снимка не будет");
  return false;
}
