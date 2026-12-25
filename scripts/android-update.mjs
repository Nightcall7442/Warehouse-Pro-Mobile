#!/usr/bin/env node
/**
 * Новая версия поверх прежней, как её ставят на телефоны: вход остался, а заказ,
 * набранный без связи прежней версией, не потерян и ушёл один раз.
 *
 * ── Зачем ─────────────────────────────────────────────────────────────
 *
 * Приложение раздают файлом, и новую сборку ставят руками поверх старой. У
 * кого-то в этот миг лежит неотправленный заказ, кто-то не помнит пароля.
 * Разойдись две версии в том, как хранят очередь и вход, — пропали бы и заказ, и
 * рабочее утро, а проверки одной версии этого не видят.
 *
 *   APK=<новая версия> node scripts/android-update.mjs agent <папка для снимков>
 *
 * На эмуляторе уже стоит прежняя версия. Нужны сервер и DATABASE_URL.
 */
import { came, job, openTab, PATIENT_S } from "./android/day.mjs";
import { adb, APP, back, byId, finish, hideKeyboard, press, say, screen, see, shell, shot, signIn, sleep, start, tap, trouble, width } from "./android/phone.mjs";
import { connect, newOrders } from "./android/server.mjs";

/** Подпись или любое слово на кнопке: у прежней версии первым на ней стоит значок, и для системы он тоже буква. */
const said = word => n => n.press && [n.desc, n.text, ...n.words].some(w => w.startsWith(word));
const version = () => (shell(`dumpsys package ${APP}`).match(/versionName=(\S+)/) ?? [])[1] ?? "?";

/** Магазины: у нынешних строк есть метка, у прежних она только у списка. */
function shopIn(ui) {
  const list = ui.find(byId("shop-picker-list"));
  return ui.find(byId(/^order-shop-\d+$/)) ?? (list && ui.find(n => n.press && n.w > width * 0.7 && n.y > list.top && n.y < list.top + list.h));
}

/**
 * Товар, который есть на складе: у 1.0.0 нажимается и пустой, только в заказ не ложится.
 * Там «в заказ» клала сама строка с картинкой, а с 1.1 картинка открывает окно
 * количества — поэтому кнопка первой, картинка, только если кнопок нет вовсе.
 */
const goodIn = ui => [/^add-\d+$/, /^picker-thumb-\d+$/].map(tag => ui.find(n => tag.test(n.id)
  && /^$|[1-9]/.test(ui.find(byId(`picker-stock-${n.id.split("-").pop()}`))?.text ?? ""))).find(Boolean);

/** Дойти до «Подтвердить заказ». Экраны двух версий разные, слова на кнопках одни. */
async function fill() {
  // Когда нажали. Экран через шесть секунд тот же — касание пропало, и человек нажимает ещё раз.
  let shop = 0, goods = 0;
  const over = at => Date.now() - at > 6000;
  for (const until = Date.now() + 150_000; Date.now() < until;) {
    const ui = await screen(800);
    const ready = ui.find(said("Подтвердить заказ"));
    if (ready) return ready;
    // Вместо «В заказ» открылось количество: закрыть — сперва клавиатуру, потом окно — и нажать снова.
    if (ui.some(byId("amount-window"))) { goods = 0; back(); await sleep(900); continue; }
    const done = goods ? ui.find(byId("picker-done")) : null;
    const item = done || !over(goods) ? null : goodIn(ui);
    const row = item || !over(shop) ? null : shopIn(ui);
    // «Назад» ради клавиатуры могло закрыть и само окно товаров — тогда открыть его снова.
    const next = done ?? item ?? row ?? ui.find(said("Продолжить")) ?? (shop && !goods ? ui.find(said("Добавить товар")) : null);
    if (!next) continue;
    if (next === item) goods = Date.now(); else if (next === row) shop = Date.now();
    press(next);
    await sleep(900);
    hideKeyboard();
  }
  throw new Error("до «Подтвердить заказ» не дошли");
}

console.log("::group::Новая версия поверх прежней");
const first = await signIn();
if (first) {
  const made = await job("заказ в прежней версии", async () => {
    await openTab("Главная");
    await tap("Новый заказ", said("Новый заказ"));
    const submit = await fill();
    shot(["прежняя версия", "проверка заказа"]);
    await connect(false);
    press(submit);
    for (let i = 0; i < 40 && (await screen(700)).some(said("Подтвердить заказ")); i++) if (i === 39) throw new Error("заказ не ушёл с экрана");
    shot(["прежняя версия", "записан без связи"]);
    return true;
  });
  if (made && newOrders().length > 0) trouble("связь не пропала", ["заказ в прежней версии"], "Заказ дошёл, хотя телефон был без сети: проверка ничего не проверила.");
  if (!made) await connect(false);

  const was = version();
  adb("install", "-r", process.env.APK ?? "app-release.apk");
  say(`поставили поверх: была ${was}, стала ${version()}`);
  await job("первый запуск новой версии", async () => {
    await start();
    await openTab("Заказы", 40);
    if (made && !(await see(byId(/^queued-/)))) throw new Error("заказа, набранного прежней версией, на телефоне нет");
    shot(["новая версия", "вход остался"]);
  });

  await connect(true);
  if (made) {
    await job("связь вернулась", async () => {
      await came("заказ прежней версии", () => newOrders().length > 0, PATIENT_S);
      shell(`am force-stop ${APP}`);
      await start();
      await sleep(45_000);
      if (newOrders().length > 1) trouble("заказ ушёл не один раз", ["связь вернулась"], newOrders().join("\n"));
      if (await see(byId("unsent-strip"), 5)) trouble("всё ушло, а телефон говорит «не отправлено»", ["связь вернулась"], (await screen()).map(n => n.text).filter(Boolean).join("\n"));
      shot(["новая версия", "всё дошло"]);
    });
  }
}
finish(Boolean(first));
