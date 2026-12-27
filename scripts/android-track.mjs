#!/usr/bin/env node
/**
 * Слежение на настоящем Android: включить его пальцем, убрать телефон в карман,
 * проехать маршрут — и посмотреть, что из этого оказалось на сервере.
 *
 * ── Зачем ──────────────────────────────────────────────────────────────
 *
 * Слежение живёт вне экранов: служба с уведомлением, задания системы, буфер на
 * диске. В браузере ничего этого нет, а на телефоне поломка молчит: переключатель
 * горит, а карта у руководителя пустая.
 *
 *   node scripts/android-track.mjs agent <папка для снимков>
 *
 * Едем тремя отрезками: экран погашен; пропала связь; приложение смахнули из
 * недавних. Нужны эмулятор и сервер, как у обхода (android-walk.mjs), и
 * DATABASE_URL — точки считаются там, где их увидит руководитель.
 */
import { go, openGps, road, sleepScreen, turnOn, wakeScreen } from "./android/gps.mjs";
import { APP, byId, fell, finish, height, keep, say, screen, see, shell, shot, signIn, sleep, start, trouble, width } from "./android/phone.mjs";
import { connect, me, sql } from "./android/server.mjs";

/** Обещано «в пути — раз в две минуты»; столько молчать уже нельзя. */
const SILENT_MIN = 5;
/** Хуже этого сервер точку не берёт ни на карту, ни в проверку визита (web services/visit-stay). */
const ROUGH_M = 200;
const MINUTE = Number(process.env.MINUTE_MS ?? 60_000);

// ── Что на сервере ─────────────────────────────────────────────────────

const [[already]] = sql("SELECT COALESCE(MAX(id), 0) FROM agent_locations");

const metres = (a, b) => Math.round(Math.hypot((a.lat - b.lat) * 111_320, (a.lng - b.lng) * 111_320 * Math.cos(a.lat * Math.PI / 180)));

/** Точки этой поездки по времени съёмки; off — на сколько метров мимо того места, где телефон был. */
function points() {
  return sql(`SELECT UNIX_TIMESTAMP(COALESCE(recorded_at, created_at)), UNIX_TIMESTAMP(created_at), lat, lng, COALESCE(accuracy, 0) FROM agent_locations WHERE id > ${already} AND agent_id = ${me} ORDER BY 1`)
    .map(row => { const [t, got, lat, lng, accuracy] = row.map(Number); return { t: t * 1000, late: got - t, lat, lng, accuracy }; })
    .map(p => ({ ...p, off: metres(p, road.reduce((best, r) => (Math.abs(r.t - p.t) < Math.abs(best.t - p.t) ? r : best), road[0])) }));
}

const legs = [];
async function ride(what, minutes) {
  const from = Date.now();
  say(`Едем ${minutes} мин: ${what}`);
  for (let i = 0; i < minutes; i++) { await sleep(MINUTE); say(`  ${i + 1} мин, точек на сервере: ${points().length}`); }
  legs.push({ what, from, to: Date.now() });
}

// ── Телефон ────────────────────────────────────────────────────────────

/** Уведомление службы Android показывает не сразу: с двенадцатой версии — секунд через десять. */
async function noticed() {
  for (let i = 0; i < 12; i++) { if (shell("dumpsys notification --noredact").includes("Слежение включено")) return true; await sleep(2500); }
  return false;
}

/** Приложение в списке недавних: осталось ли, и номер его задачи. */
const recent = () => shell("dumpsys activity recents").split("\n").find(l => /Recent #\d+/.test(l) && l.includes(APP));

async function swipeAway() {
  await wakeScreen();
  shell("input keyevent 187");
  await sleep(2500);
  shot(["недавние"]);
  shell(`input swipe ${width / 2} ${Math.round(height * 0.5)} ${width / 2} ${Math.round(height * 0.03)} 200`);
  await sleep(2500);
  // Жест у каждой оболочки свой. Не вышел — просим систему о том же, о чём просит он.
  const task = recent()?.match(/Task\{\S+ #(\d+)/)?.[1];
  if (task) { shell(`am stack remove ${task}`); await sleep(2500); }
  if (recent()) trouble("приложение не смахнулось", ["слежение", "смахнули из недавних"], "Проверка ничего не проверила: приложение осталось открытым.");
  else say(`  приложение смахнули${task ? " командой: жест не сработал" : ""}`);
}

// ── Поездка ────────────────────────────────────────────────────────────

console.log(`::group::Слежение, роль ${process.argv[2]}`);
const first = await signIn();
let on = false;
if (first) {
  // Вход раздал разрешения сам, а человек проходит через окна системы.
  for (const p of ["ACCESS_BACKGROUND_LOCATION", "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"]) shell(`pm revoke ${APP} android.permission.${p}`);
  await start();
  go();
  const wheels = setInterval(go, 3000);
  on = await turnOn();
  if (on) {
    const service = shell(`dumpsys activity services ${APP}`);
    if (!/LocationTaskService/.test(service) || !/isForeground=true/.test(service)) trouble("нет службы слежения", ["GPS", "включили"], service.slice(0, 4000));
    if (!(await noticed())) trouble("нет уведомления о слежении", ["GPS", "включили"], "Человек не видит, что за ним следят, а система закрывает службу без уведомления.");
    keep("location.txt", shell("dumpsys location"));

    // На зарядке телефон не засыпает — в кармане он не на зарядке.
    shell("dumpsys battery unplug");
    sleepScreen();
    await ride("экран погашен", 8);
    await fell(["слежение", "экран погашен"]);

    sleepScreen();
    await connect(false);
    await ride("связи нет", 6);
    await connect(true);
    await fell(["слежение", "связи нет"]);

    await swipeAway();
    sleepScreen();
    await ride("смахнули из недавних", 8);

    await wakeScreen();
    await start();
    // Окно убрали, а код жив: открыться обязано на той же странице, с которой ушли.
    if (!(await see(byId("gps-track"), 40))) trouble("открылось не там, откуда ушли", ["слежение", "смахнули из недавних"], (await screen()).map(n => n.text).filter(Boolean).join("\n"));
    const ui = await openGps();
    shot(["вернулись", "GPS"]);
    say(`На экране: ${ui.map(n => n.text).filter(t => /Слежение|Последняя|Не отправлено|\d\d:\d\d/.test(t)).join(" | ")}`);
    await sleep(MINUTE / 2);
    clearInterval(wheels);

    const all = points();
    const table = all.map(p => `${new Date(p.t).toISOString().slice(11, 19)}  точность ${Math.round(p.accuracy)} м, мимо на ${p.off} м, до сервера ${p.late} с`).join("\n");
    say(table);
    for (const { what, from, to } of legs) {
      const good = all.filter(p => p.t >= from && p.t <= to && p.accuracy <= ROUGH_M);
      const times = [from, ...good.map(p => p.t), to];
      const silent = Math.max(...times.slice(1).map((t, i) => t - times[i])) / MINUTE;
      say(`${what}: годных точек ${good.length}, дольше всего молчали ${silent.toFixed(1)} мин`);
      if (silent > SILENT_MIN) trouble(`следа нет ${Math.round(silent)} мин`, ["слежение", what], table);
    }
    const astray = all.filter(p => p.accuracy <= ROUGH_M && p.off > 300);
    if (astray.length > 0) trouble("точки не там, где был телефон", ["слежение"], table);
    keep("jobs.txt", shell(`dumpsys jobscheduler ${APP}`));
    keep("log.txt", shell("logcat -d -v time -t 3000 *:W"));
  } else clearInterval(wheels);
}
finish(on);
