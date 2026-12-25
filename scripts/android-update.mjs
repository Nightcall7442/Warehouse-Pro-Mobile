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
import { adb, APP, byId, finish, hideKeyboard, name, press, say, screen, see, shell, shot, signIn, sleep, start, tap, trouble, width } from "./android/phone.mjs";
import { connect, newOrders } from "./android/server.mjs";

const said = word => n => n.press && name(n).startsWith(word);
const version = () => (shell(`dumpsys package ${APP}`).match(/versionName=(\S+)/) ?? [])[1] ?? "?";

/** Магазины: у нынешних строк есть метка, у прежних она только у списка. */
function shopIn(ui) {
  const list = ui.find(byId("shop-picker-list"));
  return ui.find(byId(/^order-shop-\d+$/)) ?? (list && ui.find(n => n.press && n.w > width * 0.7 && n.y > list.top && n.y < list.top + list.h));
}

/** Дойти до «Подтвердить заказ». Экраны двух версий разные, слова на кнопках одни. */
async function fill() {
  let shop = false, goods = false;
  for (const until = Date.now() + 150_000; Date.now() < until;) {
    const ui = await screen(800);
    const ready = ui.find(said("Подтвердить заказ"));
    if (ready) return ready;
    const item = goods ? null : ui.find(byId(/^(add|picker-thumb)-\d+$/));
    const done = goods ? ui.find(byId("picker-done")) : null;
    const row = shop || item ? null : shopIn(ui);
    const next = item ?? done ?? row ?? ui.find(said("Продолжить"));
    if (!next) continue;
    if (item) goods = true; else if (row) shop = true;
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
