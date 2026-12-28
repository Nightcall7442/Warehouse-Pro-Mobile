#!/usr/bin/env node
/**
 * Новая версия приезжает сама — на настоящем Android: скачалась, ничего не
 * перезапустив; включилась по нажатию, и заказ без связи со слежением это
 * пережили. Потом приезжает сломанная — и телефон сам возвращается к прежней,
 * не застряв на заставке: включили её нажатием или она включилась при запуске.
 *
 * ── Зачем ─────────────────────────────────────────────────────────────
 *
 * Обновление получают сразу все телефоны, и поправить его руками уже нельзя:
 * ошибись оно в возврате к прежней версии — приложение не откроется ни у кого.
 * Включает и возвращает версии родной код (expo-updates и modules/close-on-crash),
 * а проверки в браузере его не видят.
 *
 * Три известных недостатка родной части APK 1.1.4 здесь жёлтые, а не красные: по
 * воздуху их не исправить, только новым APK. Видны они лишь после сломанной версии.
 * — Приложение может закрыться ещё раз и открыться со второго. Место приходит в
 *   первую же секунду и запускает код само, пока библиотека меняет сломанную версию
 *   на прежнюю, — и чужую ошибку она записывает на прежнюю.
 * — Тогда вместо прежней откроется версия из APK, если прежнюю включили нажатием и
 *   с тех пор приложение не запускали заново: удачный запуск библиотека считает
 *   только с начала процесса, а версию с одной неудачей и без удач больше не берёт.
 * — Вернувшись сама, без перезапуска, прежняя не следит до следующего запуска:
 *   убирая сломанную, библиотека забывает и её.
 *
 *   UPDATES=<папка с версиями> node scripts/android-selfupdate.mjs agent <папка для снимков>
 *
 * В папке лежат new и broken — их, эмулятор и сервер готовит
 * .github/workflows/android.yml. Он же ставит APK: тот, что уже у людей, если
 * новая версия поедет к нему по воздуху. Нужен DATABASE_URL.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { came, job, opened, openTab, order, PATIENT_S } from "./android/day.mjs";
import { go, sleepScreen, startFrom, turnOn, wakeScreen } from "./android/gps.mjs";
import { adb, APP, byId, finish, front, inside, keep, press, reach, ROLE, say, screen, see, shell, shot, signIn, sleep, start, tabsOf, tap, trouble } from "./android/phone.mjs";
import { connect, fullStock, newOrders, pointsSince } from "./android/server.mjs";

const updates = spawn(process.execPath, [fileURLToPath(new URL("android/update-server.mjs", import.meta.url)), process.env.UPDATES ?? "update"], { stdio: ["ignore", "pipe", "inherit"] });
process.on("exit", () => updates.kill());
await once(updates.stdout, "data");
const ask = async (path, method) => (await fetch(`http://127.0.0.1:3200/${path}`, { method })).json();
const publish = (dir, version) => ask(`publish/${dir}/${version}`, "PUT");
const questions = async () => (await ask("asked")).questions;

async function until(what, ready, seconds) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(1500)) if (await ready()) return;
  throw new Error(`${what}: не дождались за ${seconds} с`);
}
const pid = () => shell(`pidof ${APP}`).trim();
const text = n => [n.desc, n.text, ...n.words].join(" ");
const ROW = byId("profile-version-row");

/** Профиль: какая версия работает и что о новой сказано под ней. */
async function version() {
  await openTab("Профиль", 40);
  const row = await reach("Версия приложения", ROW);
  return { row, number: text(row).match(/\d+\.\d+\.\d+/)?.[0], note: text(row) };
}
/** Спросить нажатием и дождаться, пока новая скачается. Скачалась уже сама — не нажимаем: это бы её и включило. */
async function offered(number) {
  const news = n => ROW(n) && text(n).includes(`Вышла версия ${number}`);
  const { row: now } = await version();
  if (!news(now)) press(now);
  const row = await see(news, 120);
  if (!row) throw new Error(`новую ${number} не предложили`);
  shot(["профиль", `вышла ${number}`]);
  return row;
}
/** `inApk` — версия из APK: где её вместо прежней прощают, сказано вверху файла. */
async function works(number, inApk) {
  const now = await version();
  shot(["профиль", `работает ${now.number}`]);
  if (now.number === number) return number;
  if (now.number !== inApk) throw new Error(`работает ${now.number}, а должна ${number}`);
  say(`  ? вместо ${number} открылась ${inApk} из APK`);
  console.log(`::warning title=${ROLE}: после сломанной версии::Открылась не прежняя (${number}), а версия из APK (${inApk}).`);
  return inApk;
}
const reopen = async () => { shell(`am force-stop ${APP}`); await start(); };

/** Окна приложения нет: закрылось. Пока оно открывается заново, его тоже не видно, — смотрим дважды. */
const closed = async () => { for (let i = 0; i < 2; i++) { if (front() === APP) return false; await sleep(2500); } return true; };
/**
 * Открыть после сломанной версии и больше ничего не трогать: прежняя должна
 * показаться сама. Закрылось — человек откроет ещё раз; стоит на заставке — беда:
 * со слежением процесс живёт сутками, и стояла бы она до перезагрузки телефона.
 */
async function comesBack(number, tries, inApk) {
  for (let i = 1; i <= tries; i++) {
    const from = Date.now();
    await start();
    while (Date.now() - from < 90_000 && !(await closed())) if (tabsOf(await screen()).length >= 3) {
      say(`  прежняя открылась: раз ${i}, за ${Math.round((Date.now() - from) / 1000)} с`);
      return works(number, inApk);
    }
    const how = front() === APP ? "стоит" : "закрылась";
    shot([how, number, String(i)]);
    keep(`${how}-${number}-${i}.txt`, shell("logcat -d -v time -t 4000 *:W"));
    if (how === "стоит") { inside(how); throw new Error("после сломанной версии приложение стоит и не открывается"); }
    say(`  ? закрылась, раз ${i}`);
    console.log(`::warning title=${ROLE}: после сломанной версии::Приложение закрылось, прежняя (${number}) откроется со следующего раза.`);
  }
  throw new Error("после сломанной версии приложение закрывается");
}

/** В пути, с погашенным экраном: точка, снятая уже после этой минуты. */
async function tracked(what) {
  const since = Date.now();
  const wheels = setInterval(go, 3000);
  sleepScreen();
  await came(`точка слежения ${what}`, () => pointsSince(since) > 0, 6 * 60);
  clearInterval(wheels);
  await wakeScreen();
  await start();
}

console.log("::group::Новая версия приезжает сама");
adb("reverse", "tcp:3200", "tcp:3200");
// Журнал мал, и Android первыми выбрасывает из него строки самого разговорчивого — нашего приложения.
shell("logcat -G 16M");
fullStock();
const first = await signIn();
if (first) {
  startFrom({ lat: 41.5530, lng: 60.6318 });
  go();
  const { number: own } = await version();
  say(`в APK версия ${own}`);

  await job("новой нет", async () => {
    // Первый раз при запуске спросила сама библиотека.
    if ((await questions()) === 0) trouble("при запуске о новой версии не спросили", ["запуск"], shell("logcat -d -v time -s dev.expo.updates"));
    const was = await questions();
    press((await version()).row);
    await until("нажали на версию, а сервер не спрошен", async () => (await questions()) > was, 30);
    if ((await version()).note.includes("Вышла")) throw new Error("предлагает версию, которой нет");
  });
  const riding = await job("слежение включено", async () => { await openTab("Главная"); return turnOn(); });

  await job("новая скачана и ждёт", async () => {
    const was = pid();
    await publish("new", "9.9.9");
    await offered("9.9.9");
    if (pid() !== was) throw new Error("приложение перезапустилось само");
    await works(own);
  });

  // Списки для заказа без связи телефон берёт из прошлого раза — первый заказ со связью.
  const busy = new Set();
  await job("заказ со связью", async () => { await order("заказ со связью", busy); await came("заказ со связью", () => newOrders().length === 1, 30); });
  const had = newOrders().length;
  await connect(false);
  const made = await job("заказ без связи", async () => { await order("заказ без связи", busy); return true; });
  if (newOrders().length > had) trouble("связь не пропала", ["заказ без связи"], "Заказ дошёл, хотя телефон был без сети: проверка ничего не проверила.");
  await job("включили нажатием на главной", async () => {
    await openTab("Главная");
    await see(byId("update-ready"));
    shot(["главная", "вышла новая"]);
    await tap("Вышла версия", byId("update-ready"));
    await sleep(1500);
    shot(["включаем"]);
    if (!(await opened(90))) throw new Error("после включения приложение не открылось");
    shot(["главная", "новая версия"]);
    await works("9.9.9");
    await openTab("Заказы");
    if (made && !(await see(byId(/^queued-/)))) throw new Error("заказа, набранного до обновления, на телефоне нет");
    shot(["заказ на месте"]);
  });
  await connect(true);
  if (made) await job("связь вернулась", async () => {
    await came("заказ, набранный до обновления", () => newOrders().length > had, PATIENT_S);
    if (newOrders().length > had + 1) trouble("заказ ушёл не один раз", ["связь вернулась"], newOrders().join("\n"));
  });
  if (riding) await job("слежение после обновления", () => tracked("после обновления"));

  await job("сломанная версия: закрылась, а не осталась пустой", async () => {
    await publish("broken", "9.9.10");
    const row = await offered("9.9.10");
    const was = pid();
    press(row);
    // Пока Android записывает падение, процесса два: открытое в эту минуту закрылось бы вместе с ним.
    await until("сломанная версия не закрыла приложение", () => !pid().split(" ").includes(was), 40);
    shot(["сломанная закрылась"]);
  });
  // Слежение заводит приложение и без окна — могло успеть разобраться раньше нас, а могло и помешать.
  const back = await job("открыли снова — работает прежняя", () => comesBack("9.9.9", 2, own)) ?? "9.9.9";
  await job("сломанную больше не предлагают", async () => {
    const was = await questions();
    await reopen();
    // Библиотека снова скажет «скачана»: переспрашивает уже приложение.
    await until("скачанную не переспросили", async () => (await questions()) >= was + 2, 60);
    await sleep(3000);
    await openTab("Каталог");
    await openTab("Главная");
    if (await see(byId("update-ready"), 6)) throw new Error("на главной снова зовут включить сломанную версию");
    const { number, note } = await version();
    if (number !== back || note.includes("Вышла")) throw new Error(`в профиле: ${note}`);
  });

  await job("исправленная включилась сама при следующем запуске", async () => {
    await publish("new", "9.9.11");
    await reopen();
    await offered("9.9.11");
    await reopen();
    await works("9.9.11");
  });
  await job("сломанная включилась сама при запуске — открылась прежняя", async () => {
    await publish("broken", "9.9.12");
    await offered("9.9.12");
    // Закрыто совсем: до нас приложение не заведёт никто, и разбираться ему уже с окном.
    shell(`am force-stop ${APP}`);
    await comesBack("9.9.11", 2);
  });
  if (riding) await job("слежение после возврата к прежней и нового запуска", async () => { await reopen(); await tracked("после возврата к прежней версии"); });
  keep("updates.txt", shell("logcat -d -v time -s dev.expo.updates"));
  keep("tasks.txt", shell("logcat -d -v time -s TaskService"));
  keep("log.txt", shell("logcat -d -v time -t 3000 *:W"));
}
// Сломанные версии здесь падают нарочно.
finish(Boolean(first), true);
